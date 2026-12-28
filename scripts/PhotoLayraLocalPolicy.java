/*
 * PhotoLayra local-only OTA policy for Capgo updater 9.1.9.
 * Distributed with the reproducible MPL-2.0 upstream source patch.
 */
package ee.forgr.capacitor_updater;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermission;
import java.security.*;
import java.util.*;

final class PhotoLayraLocalPolicy {
    static final long MAX_CIPHER = 10L * 1024 * 1024;
    static final long MAX_EXPANDED = 64L * 1024 * 1024;
    static final int MAX_ENTRIES = 512;
    private static final Set<String> WEB_EXT = new HashSet<>(Arrays.asList(
        "html","htm","js","mjs","css","json","webmanifest","svg","png","jpeg","jpg","webp","gif","ico","avif",
        "woff","woff2","ttf","otf","eot","txt","map","xml","mp3","ogg","wav","mp4","webm","pdf"
    ));
    private PhotoLayraLocalPolicy() {}

    static void requireDigest(String value) throws IOException {
        if (value == null || !value.matches("[a-f0-9]{64}")) throw new IOException("Invalid signed digest");
    }

    // Caller provides private roots taken from Context, never from bridge input.
    static File requireStage(File staging, long bytes, File... roots) throws IOException {
        if (bytes < 16 || bytes % 16 != 0 || bytes > MAX_CIPHER || staging == null) throw new IOException("Invalid encrypted stage length");
        File canonical = staging.getCanonicalFile();
        if (!canonical.equals(staging.getAbsoluteFile()) || Files.isSymbolicLink(staging.toPath()) ||
            !Files.isRegularFile(canonical.toPath(),LinkOption.NOFOLLOW_LINKS) || canonical.length() != bytes) {
            throw new IOException("Stage is not a canonical regular file of signed length");
        }
        boolean privateChild=false;
        for (File root:roots) {
            if (root != null && canonical.getPath().startsWith(root.getCanonicalPath()+File.separator)) privateChild=true;
        }
        if (!privateChild) throw new IOException("Stage outside application private storage");
        Set<PosixFilePermission> perms=Files.getPosixFilePermissions(canonical.toPath(),LinkOption.NOFOLLOW_LINKS);
        if (perms.contains(PosixFilePermission.OWNER_WRITE) || perms.contains(PosixFilePermission.GROUP_WRITE) ||
            perms.contains(PosixFilePermission.OTHERS_WRITE) || perms.contains(PosixFilePermission.GROUP_READ) ||
            perms.contains(PosixFilePermission.OTHERS_READ)) throw new IOException("Stage must be owner-readable only");
        return canonical;
    }

    // Read the exact verified stage again, bounded by the signed length. Never fetch network data.
    static void copyVerified(File stage, File destination, long bytes, String cipherSha) throws IOException {
        requireDigest(cipherSha);
        MessageDigest digest;
        try { digest = MessageDigest.getInstance("SHA-256"); }
        catch (GeneralSecurityException error) { throw new IOException("SHA-256 unavailable",error); }
        long count=0; boolean created=false, success=false;
        try {
            Files.createFile(destination.toPath(),java.nio.file.attribute.PosixFilePermissions.asFileAttribute(
                java.nio.file.attribute.PosixFilePermissions.fromString("rw-------")));
            created=true;
            try (InputStream in=Files.newInputStream(stage.toPath(),StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);
                 OutputStream out=Files.newOutputStream(destination.toPath(),StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS)) {
                byte[] data=new byte[8192];
                for(int n;(n=in.read(data))!=-1;) {
                    if (n == 0) continue;
                    if (count+n > bytes || count+n > MAX_CIPHER) throw new IOException("Encrypted stage exceeds signed length");
                    digest.update(data,0,n);out.write(data,0,n);count+=n;
                }
            }
            if(count!=bytes || !hex(digest.digest()).equals(cipherSha)) throw new IOException("Encrypted stage changed");
            success=true;
        } finally {
            if(created&&!success) Files.deleteIfExists(destination.toPath());
        }
    }

    static String hex(byte[] bytes) {
        StringBuilder b=new StringBuilder(bytes.length*2);
        for(byte v:bytes)b.append(Character.forDigit((v>>>4)&15,16)).append(Character.forDigit(v&15,16));
        return b.toString();
    }

    static void requireWebName(String name, boolean directory) throws IOException {
        if(name==null||name.length()<1||name.length()>512||name.startsWith("/")||name.contains("\\")||
          !name.matches("[\\x21-\\x7E]+")||name.contains(":"))throw new IOException("Invalid web archive path");
        String p=directory&&name.endsWith("/")?name.substring(0,name.length()-1):name;
        if(p.isEmpty()||(!directory&&name.endsWith("/")))throw new IOException("Invalid web archive directory");
        for(String segment:p.split("/",-1)) {
            if(segment.isEmpty()||segment.equals(".")||segment.equals("..")||
                segment.startsWith(".")||!segment.matches("[A-Za-z0-9_@+.,~-]+"))throw new IOException("Unsafe web archive segment");
        }
        if(!directory){
            String base=p.substring(p.lastIndexOf('/')+1);int dot=base.lastIndexOf('.');
            if(dot<1||!WEB_EXT.contains(base.substring(dot+1).toLowerCase(Locale.ROOT)))throw new IOException("Non-web archive file");
        }
    }

    private static int u16(RandomAccessFile f) throws IOException {return f.readUnsignedByte()|(f.readUnsignedByte()<<8);}
    private static long u32(RandomAccessFile f) throws IOException {return (long)u16(f)|((long)u16(f)<<16);}
    private static String ascii(RandomAccessFile f,int n) throws IOException {
        if(n<1||n>512)throw new IOException("ZIP path length");
        byte[] b=new byte[n];f.readFully(b);
        for(byte x:b)if((x&255)>127||x<33)throw new IOException("Non-ASCII ZIP path");
        return new String(b,StandardCharsets.US_ASCII);
    }
    private static void extras(RandomAccessFile f,int n) throws IOException {
        long end=f.getFilePointer()+n;
        while(f.getFilePointer()<end) {
            if(end-f.getFilePointer()<4)throw new IOException("ZIP extra truncated");
            int tag=u16(f),size=u16(f);
            if(tag==1||tag==0x7075||end-f.getFilePointer()<size)throw new IOException("Unsupported ZIP64/alternate path extra");
            f.seek(f.getFilePointer()+size);
        }
    }
    private static final class Entry {
        final String name; final long local,compressed,plain,crc; final int flags,method;
        Entry(String n,long l,long c,long p,long r,int f,int m){name=n;local=l;compressed=c;plain=p;crc=r;flags=f;method=m;}
    }

    /**
     * Check both central and local ZIP headers before upstream extraction. Java ZipEntry
     * does not expose Unix mode; central directory inspection rejects encoded symlinks.
     * Reject ZIP64, encryption, hidden local entries, duplicate paths and alternate names.
     */
    static void validateArchive(File f) throws IOException {
        if(!f.isFile() || Files.isSymbolicLink(f.toPath()) || f.length()<22 || f.length()>MAX_CIPHER)throw new IOException("Invalid decrypted archive");
        try(RandomAccessFile z=new RandomAccessFile(f,"r")){
            long end=z.length()-22;
            // PhotoLayra bundles are deterministic single-disk ZIPs without archive comments.
            z.seek(end);
            if(u32(z)!=0x06054b50L||u16(z)!=0||u16(z)!=0)throw new IOException("ZIP EOCD invalid");
            int inDisk=u16(z),total=u16(z);
            long centralSize=u32(z),centralOffset=u32(z);
            if(u16(z)!=0||total<1||total>MAX_ENTRIES||inDisk!=total||centralOffset+centralSize!=end)throw new IOException("ZIP central directory invalid");
            z.seek(centralOffset);
            ArrayList<Entry> entries=new ArrayList<>(); HashSet<String> paths=new HashSet<>();
            long expanded=0; boolean rootIndex=false;
            for(int i=0;i<total;i++){
                if(z.getFilePointer()+46>end||u32(z)!=0x02014b50L)throw new IOException("ZIP central entry invalid");
                int made=u16(z); u16(z); int flags=u16(z),method=u16(z);u16(z);u16(z);
                long crc=u32(z),comp=u32(z),plain=u32(z);
                int nameLen=u16(z),extraLen=u16(z),commentLen=u16(z),disk=u16(z);u16(z);
                long attrs=u32(z),local=u32(z);
                if(disk!=0||local>=centralOffset||comp>MAX_CIPHER||plain>MAX_EXPANDED||
                   (flags&~0x080e)!=0||(method!=0&&method!=8)||commentLen!=0)throw new IOException("Unsupported ZIP entry");
                String name=ascii(z,nameLen);boolean dir=name.endsWith("/");
                requireWebName(name,dir);
                // Reject any Unix special mode, including symlinks even when creator host is malformed.
                int mode=(int)(attrs>>>16)&0170000;
                if(mode!=0&&mode!=(dir?0040000:0100000))throw new IOException("ZIP special file rejected");
                if((attrs&0x10)!=0&&!dir)throw new IOException("ZIP directory mode mismatch");
                if(!paths.add((dir?name.substring(0,name.length()-1):name).toLowerCase(Locale.ROOT)))throw new IOException("Duplicate ZIP path");
                if(dir&&(plain!=0||crc!=0))throw new IOException("ZIP directory contains data");
                if(method==0&&comp!=plain)throw new IOException("Stored ZIP size mismatch");
                expanded+=plain;if(expanded>MAX_EXPANDED)throw new IOException("ZIP exceeds expanded bound");
                if(!dir&&name.equals("index.html")&&plain>0)rootIndex=true;
                extras(z,extraLen);
                if(z.getFilePointer()>end)throw new IOException("ZIP central entry overrun");
                entries.add(new Entry(name,local,comp,plain,crc,flags,method));
            }
            if(!rootIndex||z.getFilePointer()!=end)throw new IOException("Missing root index.html or malformed ZIP central directory");
            entries.sort(Comparator.comparingLong(e->e.local));
            long pos=0;
            for(Entry e:entries){
                if(e.local!=pos||pos+30>centralOffset)throw new IOException("Unexpected/hidden ZIP local entry");
                z.seek(pos); if(u32(z)!=0x04034b50L)throw new IOException("Invalid local ZIP header");
                u16(z);int flags=u16(z),method=u16(z);u16(z);u16(z);
                long crc=u32(z),comp=u32(z),plain=u32(z);
                int n=u16(z),x=u16(z);
                if(flags!=e.flags||method!=e.method||!ascii(z,n).equals(e.name))throw new IOException("ZIP central/local header mismatch");
                extras(z,x);
                boolean descriptor=(flags&8)!=0;
                if(!descriptor&&(crc!=e.crc||comp!=e.compressed||plain!=e.plain))throw new IOException("ZIP size/header mismatch");
                if(descriptor&&((crc!=0&&crc!=e.crc)||(comp!=0&&comp!=e.compressed)||(plain!=0&&plain!=e.plain)))throw new IOException("ZIP descriptor/header mismatch");
                pos=z.getFilePointer()+e.compressed;if(pos>centralOffset)throw new IOException("ZIP local entry overrun");
                if(descriptor){
                    z.seek(pos);long first=u32(z);long dcrc=first==0x08074b50L?u32(z):first,dc=u32(z),dp=u32(z);
                    if(dcrc!=e.crc||dc!=e.compressed||dp!=e.plain)throw new IOException("ZIP data descriptor mismatch");
                    pos=z.getFilePointer();
                }
            }
            if(pos!=centralOffset)throw new IOException("ZIP has unindexed data");
        }
    }

    static void validateTree(File root) throws IOException {
        if(root==null||!root.getCanonicalFile().equals(root.getAbsoluteFile())||!Files.isDirectory(root.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Invalid web root");
        File index=new File(root,"index.html");
        if(!Files.isRegularFile(index.toPath(),LinkOption.NOFOLLOW_LINKS)||index.length()<1)throw new IOException("Missing regular root index.html");
        long[] bounds={0,0};
        validateTreeAt(root,root,bounds);
    }
    private static void validateTreeAt(File root,File dir,long[] bounds)throws IOException {
        File[] files=dir.listFiles(); if(files==null)throw new IOException("Unreadable web root");
        for(File f:files){
            if(++bounds[0]>MAX_ENTRIES||Files.isSymbolicLink(f.toPath())||!f.getCanonicalFile().equals(f.getAbsoluteFile()))throw new IOException("Invalid expanded bundle path/count");
            boolean directory=Files.isDirectory(f.toPath(),LinkOption.NOFOLLOW_LINKS);
            String name=root.toPath().relativize(f.toPath()).toString().replace(File.separatorChar,'/');
            requireWebName(name,directory);
            if(directory)validateTreeAt(root,f,bounds);
            else if(Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS)){
                bounds[1]+=f.length();if(bounds[1]>MAX_EXPANDED)throw new IOException("Expanded bundle exceeds limit");
            }else throw new IOException("Nonregular expanded asset");
        }
    }
}
