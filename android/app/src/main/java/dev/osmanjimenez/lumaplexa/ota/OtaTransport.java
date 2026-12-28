package dev.osmanjimenez.lumaplexa.ota;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import java.security.*;
import java.util.*;
import javax.net.ssl.*;

/**
 * Internal native OTA transport foundation. Not registered as a plugin; no permission
 * or runtime activation. No WebView-supplied URLs, cookie store, proxy, referrer,
 * credential handler or auto redirects. The caller owns a canonical app-private
 * staging directory and must pass the same verified file to the local installer.
 */
public final class OtaTransport {
    static final URI MANIFEST_URI = URI.create(
            "https://osmanjimenez.github.io/PhotoLayra/updates/manifest.json");
    static final int TIMEOUT_MS = 10000;
    static final int MAX_REDIRECTS = 3;
    static final long MAX_RESPONSE_MS = 120000L;
    static final int MAX_HEADERS = 32768;
    static final int MAX_LINE = 8192;
    private static final Set<String> CDN = new HashSet<>(Arrays.asList(
            "release-assets.githubusercontent.com", "objects.githubusercontent.com"));
    private final Connector connector;

    public OtaTransport() { this(new DirectTlsConnector()); }
    OtaTransport(Connector connector) { this.connector = Objects.requireNonNull(connector); }

    // Package-private injection: only native tests/implementation, never JavaScript.
    interface Connector { Response open(URI uri) throws IOException; }
    static final class Response implements Closeable {
        final int status; final Map<String,String> headers; final InputStream body;
        private final Closeable owner;
        Response(int status, Map<String,String> headers, InputStream body, Closeable owner) {
            this.status=status; this.headers=headers; this.body=body; this.owner=owner;
        }
        String header(String name) { return headers.get(name); }
        @Override public void close() throws IOException {
            try { if(body!=null)body.close(); } finally { if(owner!=null)owner.close(); }
        }
    }
    public static final class Rejected extends IOException {
        Rejected(String reason) { super(reason); }
        Rejected(String reason,Throwable cause) { super(reason,cause); }
    }

    public byte[] fetchManifest() throws IOException {
        try(Response r=connector.open(MANIFEST_URI)) {
            requireOk(r);
            long length=contentLength(r);
            if(length>OtaManifestVerifier.MAX_ENVELOPE_BYTES)
                throw new Rejected("manifest too large");
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            copyBounded(r.body,out,null,OtaManifestVerifier.MAX_ENVELOPE_BYTES,length);
            byte[] bytes=out.toByteArray();
            if(bytes.length<2)throw new Rejected("manifest empty");
            return bytes;
        }
    }

    public File stageEncryptedBundle(OtaManifestVerifier.Manifest m, File privateDir)
            throws IOException {
        if(m==null || m.bytes<16 || m.bytes%16!=0
                || m.bytes>OtaManifestVerifier.MAX_ENCRYPTED_BYTES)
            throw new Rejected("invalid signed bundle length");
        String suffix=m.version+"-r"+m.revision;
        String expected="https://github.com/OsmanJimenez/PhotoLayra/releases/download/"
                +"ota-v"+suffix+"-"+m.commit.substring(0,12)+"/PhotoLayra-ota-"+suffix+".zip.enc";
        if(!expected.equals(m.url))throw new Rejected("bundle URL not pinned");
        URI url=absoluteHttps(m.url);
        if(!"github.com".equals(url.getHost())||url.getRawQuery()!=null)
            throw new Rejected("invalid initial release URL");
        if(privateDir==null)throw new Rejected("missing staging directory");
        File canonical=privateDir.getCanonicalFile();
        if(!canonical.equals(privateDir.getAbsoluteFile()) ||
                !Files.isDirectory(canonical.toPath(),LinkOption.NOFOLLOW_LINKS))
            throw new Rejected("staging directory must be canonical/private");
        Path temp=null; boolean success=false;
        try {
            for(int redirects=0;;redirects++) {
                URI next=null;
                try(Response response=connector.open(url)) {
                    if(isRedirect(response.status)) {
                        if(redirects>=MAX_REDIRECTS)throw new Rejected("too many release redirects");
                        next=absoluteHttps(response.header("location"));
                        if(!CDN.contains(next.getHost()))throw new Rejected("redirect host not allowed");
                    } else {
                        requireOk(response);
                        long declared=contentLength(response);
                        if(declared>=0&&declared!=m.bytes)
                            throw new Rejected("content length differs from signed length");
                        temp=Files.createTempFile(canonical.toPath(),"photolayra-r"+m.revision+"-",".zip.enc",
                                PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")));
                        if(!temp.toFile().getCanonicalFile().getParentFile().equals(canonical)
                                || Files.isSymbolicLink(temp))throw new Rejected("unsafe staging path");
                        MessageDigest digest=sha256();
                        try(OutputStream out=Files.newOutputStream(temp,StandardOpenOption.WRITE,
                                StandardOpenOption.TRUNCATE_EXISTING,LinkOption.NOFOLLOW_LINKS)) {
                            copyBounded(response.body,out,digest,m.bytes,m.bytes);
                        }
                        if(!MessageDigest.isEqual(digest.digest(),decodeHex(m.sha256)))
                            throw new Rejected("encrypted bundle digest mismatch");
                        if(Files.size(temp)!=m.bytes)throw new Rejected("staged bundle length mismatch");
                        Files.setPosixFilePermissions(temp,PosixFilePermissions.fromString("r--------"));
                    }
                }
                if(next!=null) { url=next; continue; }
                success=true;
                return temp.toFile();
            }
        } finally {
            if(!success&&temp!=null)Files.deleteIfExists(temp);
        }
    }

    private static boolean isRedirect(int status) {
        return status==301||status==302||status==303||status==307||status==308;
    }
    private static URI absoluteHttps(String raw) throws Rejected {
        if(raw==null||raw.length()>MAX_LINE)throw new Rejected("invalid redirect URI");
        try {
            URI u=new URI(raw);
            String host=u.getHost();
            if(!"https".equals(u.getScheme())||host==null||u.getRawUserInfo()!=null
                    ||u.getRawFragment()!=null||u.getPort()!=-1&&u.getPort()!=443
                    ||!u.getRawAuthority().equals(host+(u.getPort()==443?":443":""))
                    ||u.getRawPath()==null||!u.getRawPath().startsWith("/")
                    ||u.getRawPath().startsWith("//"))
                throw new Rejected("unsafe HTTPS URL");
            if(!raw.equals(u.toASCIIString()))throw new Rejected("non-ASCII HTTPS URL");
            return u;
        }catch(URISyntaxException e){throw new Rejected("invalid HTTPS URL",e);}
    }
    private static void requireOk(Response r) throws Rejected {
        if(r.status!=200||r.body==null)throw new Rejected("HTTP response not 200");
        String encoding=r.header("content-encoding");
        if(encoding!=null&&!"identity".equalsIgnoreCase(encoding))
            throw new Rejected("unsupported content encoding");
        if(r.header("content-range")!=null)throw new Rejected("partial response");
    }
    private static long contentLength(Response r) throws Rejected {
        String v=r.header("content-length"); if(v==null)return -1;
        if(!v.matches("0|[1-9][0-9]{0,18}"))throw new Rejected("invalid content length");
        try{return Long.parseLong(v);}
        catch(NumberFormatException e){throw new Rejected("content length overflow",e);}
    }
    // Reads at most limit + 1 byte and writes no byte past limit. For signed bundle
    // exact must equal limit; for manifest exact is optional Content-Length.
    private static void copyBounded(InputStream in,OutputStream out,MessageDigest digest,
                                   long limit,long exact) throws IOException {
        byte[] buf=new byte[8192]; long total=0;
        if(exact>limit)throw new Rejected("body exceeds bound");
        for(;;) {
            if(total==limit) {
                if(in.read()!=-1)throw new Rejected("response exceeds bound");
                break;
            }
            int n=in.read(buf,0,(int)Math.min(buf.length,limit-total));
            if(n<0)break;
            if(n==0) {
                int one=in.read(); if(one<0)break;
                buf[0]=(byte)one; n=1;
            }
            total+=n;
            out.write(buf,0,n); if(digest!=null)digest.update(buf,0,n);
        }
        if(exact>=0&&total!=exact)throw new Rejected("response truncated or length differs");
    }
    private static MessageDigest sha256() throws Rejected {
        try{return MessageDigest.getInstance("SHA-256");}
        catch(GeneralSecurityException e){throw new Rejected("SHA-256 unavailable",e);}
    }
    private static byte[] decodeHex(String h) throws Rejected {
        if(h==null||!h.matches("[0-9a-f]{64}"))throw new Rejected("invalid signed SHA");
        byte[] b=new byte[32];
        for(int i=0;i<32;i++)b[i]=(byte)Integer.parseInt(h.substring(2*i,2*i+2),16);
        return b;
    }

    /**
     * Restricted HTTP/1.1 over platform TLS. Fresh direct socket means no default
     * CookieHandler or Authenticator, system HTTP proxy, HTTP client cache or ambient
     * credentials. Uses platform trust + HTTPS endpoint identity and no client keys.
     * This transport is not activated until AOSP TLS and updater integration gates pass.
     */
    static final class DirectTlsConnector implements Connector {
        @Override public Response open(URI uri) throws IOException {
            URI safe=absoluteHttps(uri.toASCIIString());
            String host=safe.getHost();
            if(!host.equals("github.com")&&!CDN.contains(host)&&!safe.equals(MANIFEST_URI))
                throw new Rejected("HTTPS host not allowed");
            Socket raw=new Socket(Proxy.NO_PROXY); SSLSocket tls=null;
            boolean success=false;
            try {
                raw.connect(new InetSocketAddress(host,443),TIMEOUT_MS);
                raw.setSoTimeout(TIMEOUT_MS);
                SSLContext context=SSLContext.getInstance("TLS");
                context.init(new KeyManager[0],null,null);
                tls=(SSLSocket)context.getSocketFactory().createSocket(raw,host,443,true);
                tls.setSoTimeout(TIMEOUT_MS);
                SSLParameters parameters=tls.getSSLParameters();
                parameters.setEndpointIdentificationAlgorithm("HTTPS");
                tls.setSSLParameters(parameters);
                tls.startHandshake();
                String path=safe.getRawPath();
                if(safe.getRawQuery()!=null)path+="?"+safe.getRawQuery();
                String request="GET "+path+" HTTP/1.1\r\nHost: "+host+
                        "\r\nUser-Agent: PhotoLayra-OTA/1\r\nAccept-Encoding: identity"+
                        "\r\nConnection: close\r\n\r\n";
                OutputStream output=tls.getOutputStream();
                output.write(request.getBytes(StandardCharsets.US_ASCII));output.flush();
                Response r=parseHttp(new BufferedInputStream(
                        new DeadlineInputStream(tls.getInputStream(),MAX_RESPONSE_MS)),tls);
                success=true;return r;
            }catch(GeneralSecurityException e){throw new Rejected("TLS verification unavailable",e);}
            finally{if(!success){if(tls!=null)tls.close();else raw.close();}}
        }
    }

    // Socket read timeout bounds inactivity. This monotonic deadline additionally
    // prevents a peer from extending response lifetime indefinitely by trickling bytes.
    private static final class DeadlineInputStream extends InputStream {
        final InputStream input; final long started=System.nanoTime(), limitNanos;
        DeadlineInputStream(InputStream input,long millis){this.input=input;limitNanos=millis*1000000L;}
        private void check()throws Rejected {
            if(System.nanoTime()-started>=limitNanos)throw new Rejected("HTTP response deadline exceeded");
        }
        @Override public int read()throws IOException {check();int n=input.read();check();return n;}
        @Override public int read(byte[] b,int p,int n)throws IOException {check();int r=input.read(b,p,n);check();return r;}
        @Override public void close()throws IOException{input.close();}
    }

    // HTTP framing: strict CRLF, bounded header section, reject duplicate headers
    // that affect framing and redirection. Other repeated headers are ignored.
    static Response parseHttp(InputStream in,Closeable owner) throws IOException {
        int[] budget={MAX_HEADERS};
        String start=line(in,budget);
        if(!start.matches("HTTP/1\\.[01] [1-5][0-9]{2}( .*)?"))
            throw new Rejected("invalid HTTP status");
        int status=Integer.parseInt(start.substring(9,12));
        Map<String,String> headers=new HashMap<>();
        for(;;){
            String l=line(in,budget);if(l.isEmpty())break;
            int colon=l.indexOf(':');if(colon<1)throw new Rejected("invalid HTTP header");
            String key=l.substring(0,colon).toLowerCase(Locale.ROOT);
            if(!key.matches("[!#$%&'*+.^_`|~0-9a-z-]+"))throw new Rejected("invalid HTTP header name");
            String value=l.substring(colon+1).trim();
            if(headers.containsKey(key)&&(key.equals("content-length")||key.equals("transfer-encoding")
                    ||key.equals("location")||key.equals("content-encoding")||key.equals("content-range")))
                throw new Rejected("duplicate critical HTTP header");
            headers.put(key,value);
        }
        String transfer=headers.get("transfer-encoding"), length=headers.get("content-length");
        if(transfer!=null&&length!=null)throw new Rejected("ambiguous HTTP framing");
        InputStream body=in;
        if(transfer!=null) {
            if(!"chunked".equalsIgnoreCase(transfer))throw new Rejected("unsupported transfer encoding");
            body=new ChunkedBody(in);
        }else if(length!=null){
            long size=contentLength(new Response(status,headers,in,null));
            body=new FixedBody(in,size);
        }
        return new Response(status,headers,body,owner);
    }
    private static String line(InputStream in,int[] budget)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        for(;;){
            int c=in.read();if(c<0||--budget[0]<0||out.size()>MAX_LINE)throw new Rejected("HTTP header/line limit");
            if(c=='\r'){if(in.read()!='\n'||--budget[0]<0)throw new Rejected("invalid HTTP line ending");break;}
            if(c<32&&c!='\t'||c>126)throw new Rejected("invalid HTTP header byte");
            out.write(c);
        }
        return new String(out.toByteArray(),StandardCharsets.US_ASCII);
    }
    private static final class FixedBody extends InputStream{
        final InputStream in; long remaining;
        FixedBody(InputStream in,long n){this.in=in;remaining=n;}
        @Override public int read()throws IOException{
            if(remaining==0)return -1; int b=in.read();if(b<0)throw new Rejected("truncated HTTP body");remaining--;return b;
        }
        @Override public int read(byte[] b,int off,int len)throws IOException{
            if(len==0)return 0;if(remaining==0)return -1;
            int n=in.read(b,off,(int)Math.min(len,remaining));if(n<0)throw new Rejected("truncated HTTP body");remaining-=n;return n;
        }
        @Override public void close()throws IOException{in.close();}
    }
    private static final class ChunkedBody extends InputStream{
        final InputStream in;long remaining;boolean pendingCrlf,ended;
        final int[] framingBudget={MAX_HEADERS};
        ChunkedBody(InputStream in){this.in=in;}
        private boolean prepare()throws IOException{
            if(ended)return false;
            if(remaining>0)return true;
            if(pendingCrlf){if(in.read()!='\r'||in.read()!='\n')throw new Rejected("invalid HTTP chunk delimiter");pendingCrlf=false;}
            String size=line(in,framingBudget);
            int semicolon=size.indexOf(';');
            if(semicolon>=0)size=size.substring(0,semicolon);
            if(!size.matches("[0-9a-fA-F]{1,8}"))throw new Rejected("invalid HTTP chunk size");
            remaining=Long.parseLong(size,16);
            if(remaining==0){
                // Bounded trailing headers, never acted on.
                while(!line(in,framingBudget).isEmpty()){}
                ended=true;return false;
            }
            pendingCrlf=true;return true;
        }
        @Override public int read()throws IOException{
            if(!prepare())return -1;int b=in.read();if(b<0)throw new Rejected("truncated HTTP chunk");remaining--;return b;
        }
        @Override public int read(byte[] b,int off,int len)throws IOException{
            if(len==0)return 0;if(!prepare())return -1;
            int n=in.read(b,off,(int)Math.min(len,remaining));if(n<0)throw new Rejected("truncated HTTP chunk");remaining-=n;return n;
        }
        @Override public void close()throws IOException{in.close();}
    }
}
