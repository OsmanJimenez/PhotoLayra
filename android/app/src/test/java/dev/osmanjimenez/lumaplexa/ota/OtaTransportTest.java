package dev.osmanjimenez.lumaplexa.ota;

import org.junit.BeforeClass;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import static org.junit.Assert.*;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.ECGenParameterSpec;
import java.util.*;

public class OtaTransportTest {
    @Rule public TemporaryFolder folder=new TemporaryFolder();
    private static final byte[] BUNDLE=new byte[32];
    private static final long NOW=1798488000;
    private static final String COMMIT=repeat("ab",20);
    private static final String URL="https://github.com/OsmanJimenez/PhotoLayra/releases/download/"
            +"ota-v1.4.0-r7-abababababab/PhotoLayra-ota-1.4.0-r7.zip.enc";
    private static final String CDN_A="https://release-assets.githubusercontent.com/abc?token=fixture%2Bvalue";
    private static final String CDN_B="https://objects.githubusercontent.com/obj?q=test";
    private static KeyPair anchor;
    @BeforeClass public static void init()throws Exception{
        KeyPairGenerator gen=KeyPairGenerator.getInstance("EC");gen.initialize(new ECGenParameterSpec("secp256r1"));
        anchor=gen.generateKeyPair();Arrays.fill(BUNDLE,(byte)0x35);
    }
    static String repeat(String s,int n){StringBuilder b=new StringBuilder();for(int i=0;i<n;i++)b.append(s);return b.toString();}
    static String b64(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
    static byte[] bytes(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static String sha(byte[] data)throws Exception{
        StringBuilder b=new StringBuilder();for(byte v:MessageDigest.getInstance("SHA-256").digest(data))b.append(String.format("%02x",v&255));
        return b.toString();
    }
    static OtaManifestVerifier.Manifest valid()throws Exception{
        String session=Base64.getEncoder().encodeToString(new byte[16])+":"+Base64.getEncoder().encodeToString(new byte[256]);
        byte[] p=bytes("{\"protocol\":1,\"applicationId\":\"dev.osmanjimenez.lumaplexa\",\"channel\":\"sideload\","
        +"\"revision\":7,\"version\":\"1.4.0\",\"commit\":\""+COMMIT+"\",\"nativeMin\":5,\"nativeMax\":5,\"dataSchema\":2,"
        +"\"issuedAt\":"+(NOW-60)+",\"expiresAt\":"+(NOW+3600)+",\"url\":\""+URL+"\",\"bytes\":32,\"sha256\":\""+sha(BUNDLE)+"\","
        +"\"plainSha256\":\""+repeat("a",64)+"\",\"checksumV4\":\""+repeat("b",512)+"\",\"sessionKey\":\""+session+"\"}");
        Signature s=Signature.getInstance("SHA256withECDSA");s.initSign(anchor.getPrivate());s.update(p);
        return OtaManifestVerifier.verify(bytes("{\"payload\":\""+b64(p)+"\",\"signature\":\""+b64(s.sign())+"\"}"),anchor.getPublic(),5,6,NOW);
    }

    static Map<String,String> header(String key,String value){Map<String,String> m=new HashMap<>();m.put(key,value);return m;}
    static final class Tracked extends ByteArrayInputStream{
        boolean closed;Tracked(byte[] b){super(b);} @Override public void close(){closed=true;}
    }
    static final class Fixture implements OtaTransport.Connector {
        final List<URI> urls=new ArrayList<>();final Queue<OtaTransport.Response> responses=new ArrayDeque<>();
        final List<Tracked> streams=new ArrayList<>();int ownersClosed;
        Fixture respond(int status,Map<String,String> headers,byte[] body){
            Tracked stream=new Tracked(body);streams.add(stream);
            responses.add(new OtaTransport.Response(status,headers,stream,()->ownersClosed++));return this;
        }
        Fixture redirect(String url){return respond(302,header("location",url),new byte[0]);}
        Fixture ok(byte[] data){return respond(200,new HashMap<>(),data);}
        @Override public OtaTransport.Response open(URI uri)throws IOException{
            urls.add(uri);if(responses.isEmpty())throw new IOException("unexpected request");return responses.remove();
        }
        void assertClosed(){assertEquals(urls.size(),ownersClosed);for(int i=0;i<urls.size();i++)assertTrue(streams.get(i).closed);}
    }
    File dir()throws Exception{return folder.newFolder().getCanonicalFile();}
    void noFiles(File dir){assertNotNull(dir.list());assertEquals(0,dir.list().length);}
    void rejectBundle(Fixture f)throws Exception{
        File dir=dir();assertThrows(OtaTransport.Rejected.class,()->new OtaTransport(f).stageEncryptedBundle(valid(),dir));
        noFiles(dir);f.assertClosed();
    }

    @Test public void manifestFixedEndpointNoRedirectAndBodyClosed()throws Exception{
        Fixture f=new Fixture().ok(bytes("{}"));
        assertArrayEquals(bytes("{}"),new OtaTransport(f).fetchManifest());
        assertEquals(Collections.singletonList(OtaTransport.MANIFEST_URI),f.urls);f.assertClosed();
    }
    @Test public void manifestRedirectRejectedWithoutSecondRequest()throws Exception{
        Fixture f=new Fixture().redirect(OtaTransport.MANIFEST_URI.toString()+"?x=1");
        assertThrows(OtaTransport.Rejected.class,()->new OtaTransport(f).fetchManifest());
        assertEquals(1,f.urls.size());f.assertClosed();
    }
    @Test public void manifestRejectsOversizeDeclaredAndActual()throws Exception{
        for(Fixture f:Arrays.asList(new Fixture().ok(new byte[32769]),
                new Fixture().respond(200,header("content-length","32769"),bytes("{}")))){
            assertThrows(OtaTransport.Rejected.class,()->new OtaTransport(f).fetchManifest());f.assertClosed();
        }
    }
    @Test public void manifestRejectsTruncationAndGzipAndNon200()throws Exception{
        for(Fixture f:Arrays.asList(new Fixture().respond(200,header("content-length","3"),bytes("{}")),
                new Fixture().respond(200,header("content-encoding","gzip"),bytes("{}")),
                new Fixture().respond(404,new HashMap<>(),bytes("{}")))){
            assertThrows(OtaTransport.Rejected.class,()->new OtaTransport(f).fetchManifest());f.assertClosed();
        }
    }
    @Test public void validReleaseRedirectsOnlyCdnAndReturnsExactPrivateReadonlyFile()throws Exception{
        Fixture f=new Fixture().redirect(CDN_A).redirect(CDN_B).ok(BUNDLE);
        File dir=dir();File out=new OtaTransport(f).stageEncryptedBundle(valid(),dir);
        assertEquals(dir,out.getCanonicalFile().getParentFile());
        assertArrayEquals(BUNDLE,Files.readAllBytes(out.toPath()));
        assertEquals(1,dir.list().length);
        assertEquals(Arrays.asList(URI.create(URL),URI.create(CDN_A),URI.create(CDN_B)),f.urls);f.assertClosed();
        assertEquals(java.nio.file.attribute.PosixFilePermissions.fromString("r--------"),Files.getPosixFilePermissions(out.toPath()));
    }
    @Test public void acceptsDirectReleaseWithoutRedirect()throws Exception{
        Fixture f=new Fixture().respond(200,header("content-length","32"),BUNDLE);
        File out=new OtaTransport(f).stageEncryptedBundle(valid(),dir());
        assertArrayEquals(BUNDLE,Files.readAllBytes(out.toPath()));f.assertClosed();
    }
    @Test public void refusesUntrustedRedirectsAndCredentialsAndPorts()throws Exception{
        for(String url:Arrays.asList("https://evil.test/x","http://release-assets.githubusercontent.com/x",
                "https://release-assets.githubusercontent.com.evil.test/x",
                "https://user@release-assets.githubusercontent.com/x","https://release-assets.githubusercontent.com:444/x",
                "https://objects.githubusercontent.com/x#frag","https://github.com/OsmanJimenez/Other/releases/x",
                "//release-assets.githubusercontent.com/x","/relative","https://RELEASE-ASSETS.githubusercontent.com/x",
                "https://release-assets.githubusercontent.com//evil")){
            Fixture f=new Fixture().redirect(url);rejectBundle(f);assertEquals(1,f.urls.size());
        }
    }
    @Test public void limitsRedirectCount()throws Exception{
        Fixture f=new Fixture().redirect(CDN_A).redirect(CDN_B).redirect(CDN_A).redirect(CDN_B);
        rejectBundle(f);assertEquals(4,f.urls.size());
    }
    @Test public void rejectOversizedAndTruncatedAndTamperedAndBadLengths()throws Exception{
        byte[] tampered=BUNDLE.clone();tampered[0]^=1;
        for(Fixture f:Arrays.asList(new Fixture().ok(Arrays.copyOf(BUNDLE,31)),
                new Fixture().ok(Arrays.copyOf(BUNDLE,33)),new Fixture().ok(tampered),
                new Fixture().respond(200,header("content-length","31"),BUNDLE),
                new Fixture().respond(200,header("content-length","10485761"),BUNDLE),
                new Fixture().respond(200,header("content-length","032"),BUNDLE),
                new Fixture().respond(200,header("content-encoding","gzip"),BUNDLE),
                new Fixture().respond(206,new HashMap<>(),BUNDLE))){
            rejectBundle(f);
        }
    }
    @Test public void cleanupWhenReadFailsAfterPartialWrite()throws Exception{
        File dir=dir();
        InputStream broken=new InputStream(){
            int count;@Override public int read()throws IOException{if(count++>5)throw new IOException("synthetic failure");return 1;}
        };
        OtaTransport.Connector connector=u->new OtaTransport.Response(200,new HashMap<>(),broken,null);
        assertThrows(IOException.class,()->new OtaTransport(connector).stageEncryptedBundle(valid(),dir));
        noFiles(dir);
    }
    @Test public void cleanupWhenConnectionCloseFailsAfterSuccessfulHash()throws Exception{
        File dir=dir();
        OtaTransport.Connector connector=u->new OtaTransport.Response(200,new HashMap<>(),
                new ByteArrayInputStream(BUNDLE),()->{throw new IOException("synthetic close failure");});
        assertThrows(IOException.class,()->new OtaTransport(connector).stageEncryptedBundle(valid(),dir));noFiles(dir);
    }
    @Test public void refusesNonCanonicalStagingDirectory()throws Exception{
        File dir=dir();File alias=new File(dir,".");
        Fixture f=new Fixture().ok(BUNDLE);
        assertThrows(OtaTransport.Rejected.class,()->new OtaTransport(f).stageEncryptedBundle(valid(),alias));
        assertEquals(0,f.urls.size());noFiles(dir);
    }
    static OtaTransport.Response http(String raw)throws IOException{
        return OtaTransport.parseHttp(new ByteArrayInputStream(bytes(raw)),null);
    }
    @Test public void parserDecodesChunkedAndFixedHttpEntity()throws Exception{
        try(OtaTransport.Response r=http("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n")){
            assertEquals(123,r.body.read());assertEquals(125,r.body.read());assertEquals(-1,r.body.read());
        }
        try(OtaTransport.Response r=http("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}")){
            assertEquals(123,r.body.read());assertEquals(125,r.body.read());assertEquals(-1,r.body.read());
        }
    }
    @Test public void parserRejectsSmugglingAndTruncatedHttpFraming()throws Exception{
        for(String raw:Arrays.asList("HTTP/1.1 200 OK\r\nContent-Length: 2\r\nContent-Length: 2\r\n\r\n{}",
                "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nTransfer-Encoding: chunked\r\n\r\n{}",
                "HTTP/1.1 200 OK\n\n{}",
                "HTTP/1.1 200 OK\r\nTransfer-Encoding: gzip, chunked\r\n\r\n",
                "HTTP/1.1 302 Found\r\nLocation: https://objects.githubusercontent.com/x\r\nLocation: https://evil.test\r\n\r\n",
                "HTTP/1.1 200 OK\r\nX-Large: "+repeat("x",9000)+"\r\n\r\n")){
            assertThrows(OtaTransport.Rejected.class,()->http(raw));
        }
        try(OtaTransport.Response r=http("HTTP/1.1 200 OK\r\nContent-Length: 3\r\n\r\n{}")){
            r.body.read();r.body.read();assertThrows(OtaTransport.Rejected.class,()->r.body.read());
        }
        try(OtaTransport.Response r=http("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\n{")){
            r.body.read();assertThrows(OtaTransport.Rejected.class,()->r.body.read());
        }
    }
}
