package ee.forgr.capacitor_updater;
import java.io.*;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.zip.*;

public class PolicyFixture {
    static int count=0;
    interface Probe{void run() throws Exception;}
    static void pass(String name,Probe p)throws Exception{p.run();count++;System.out.println("PASS "+name);}
    static void fail(String name,Probe p)throws Exception{
        try{p.run();}catch(IOException expected){count++;System.out.println("PASS rejected "+name+": "+expected.getMessage());return;}
        throw new AssertionError("Unexpected success "+name);
    }
    public static void main(String[] args)throws Exception{
        File fixtures=new File(args[0]).getCanonicalFile();
        pass("valid Python ZIP",()->PhotoLayraLocalPolicy.validateArchive(new File(fixtures,"ok.zip")));
        File stream=new File(fixtures,"stream.zip");
        try(ZipOutputStream z=new ZipOutputStream(new FileOutputStream(stream))){
            z.putNextEntry(new ZipEntry("index.html"));z.write("<html>OK</html>".getBytes("UTF-8"));z.closeEntry();
            z.putNextEntry(new ZipEntry("main.js"));z.write("console.log('test')".getBytes("UTF-8"));z.closeEntry();
        }
        pass("valid streaming Java ZIP (data descriptors)",()->PhotoLayraLocalPolicy.validateArchive(stream));
        for(String n:Arrays.asList("traversal.zip","no-root.zip","native.zip","zip-dupe.zip","zip-many.zip","zip-expanded.zip",
                "symlink.zip","mismatch.zip","trailing.zip","doubleslash.zip","hidden.zip","dotdot.zip"))fail(n,()->PhotoLayraLocalPolicy.validateArchive(new File(fixtures,n)));
        Path dir=Files.createTempDirectory(fixtures.toPath(),"private");
        Path stage=dir.resolve("verified.enc"),copy=dir.resolve("copy.enc");
        byte[] bytes=new byte[32];Arrays.fill(bytes,(byte)12);Files.write(stage,bytes);Files.setPosixFilePermissions(stage,PosixFilePermissions.fromString("r--------"));
        String digest=PhotoLayraLocalPolicy.hex(MessageDigest.getInstance("SHA-256").digest(bytes));
        pass("canonical readonly private stage",()->PhotoLayraLocalPolicy.requireStage(stage.toFile(),32,dir.toFile()));
        fail("wrong private root",()->PhotoLayraLocalPolicy.requireStage(stage.toFile(),32,new File(fixtures,"outside")));
        fail("wrong signed length",()->PhotoLayraLocalPolicy.requireStage(stage.toFile(),48,dir.toFile()));
        fail("wrong cipher SHA",()->PhotoLayraLocalPolicy.copyVerified(stage.toFile(),copy.toFile(),32,digest.substring(0,63)+"c"));
        if(Files.exists(copy))throw new AssertionError("Failed copy retained output");
        pass("bounded local copy",()->PhotoLayraLocalPolicy.copyVerified(stage.toFile(),copy.toFile(),32,digest));
        if(!Arrays.equals(Files.readAllBytes(copy),bytes)||!Arrays.equals(Files.readAllBytes(stage),bytes))throw new AssertionError("Stage mutated");
        fail("copy cannot overwrite existing file",()->PhotoLayraLocalPolicy.copyVerified(stage.toFile(),copy.toFile(),32,digest));
        if(!Arrays.equals(Files.readAllBytes(copy),bytes))throw new AssertionError("Existing destination touched");
        Path link=dir.resolve("link.enc");Files.createSymbolicLink(link,stage);
        fail("symlink stage",()->PhotoLayraLocalPolicy.requireStage(link.toFile(),32,dir.toFile()));
        Files.setPosixFilePermissions(stage,PosixFilePermissions.fromString("rw-------"));
        fail("writable stage",()->PhotoLayraLocalPolicy.requireStage(stage.toFile(),32,dir.toFile()));
        Path tree=Files.createDirectory(dir.resolve("tree"));Files.write(tree.resolve("index.html"),new byte[]{1});
        Files.write(tree.resolve("main.js"),new byte[]{2});
        pass("root index regular post-extract tree",()->PhotoLayraLocalPolicy.validateTree(tree.toFile().getCanonicalFile()));
        Files.createSymbolicLink(tree.resolve("evil.js"),tree.resolve("main.js"));
        fail("symlink extracted tree",()->PhotoLayraLocalPolicy.validateTree(tree.toFile().getCanonicalFile()));
        Files.delete(tree.resolve("evil.js"));Files.write(tree.resolve("native.apk"),new byte[]{1});
        fail("non-web extracted tree",()->PhotoLayraLocalPolicy.validateTree(tree.toFile().getCanonicalFile()));
        System.out.println("Policy fixture assertions passed: "+count);
    }
}
