package dev.osmanjimenez.lumaplexa.ota;

import org.junit.BeforeClass;
import org.junit.Test;
import static org.junit.Assert.*;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;

public class OtaManifestVerifierTest {
    private static final long NOW=1798488000L;
    private static final int NATIVE=5;
    private static final String COMMIT=repeat("ab",20);
    private static final String URL="https://github.com/OsmanJimenez/PhotoLayra/releases/download/"
          + "ota-v1.4.0-r7-abababababab/PhotoLayra-ota-1.4.0-r7.zip.enc";
    // Synthetic encrypted byte fixture, not an actual encrypted Capgo update.
    private static final byte[] BUNDLE=new byte[32];
    private static final String V4_SESSION=Base64.getEncoder().encodeToString(new byte[16])
          + ":" + Base64.getEncoder().encodeToString(new byte[256]);
    private static KeyPair anchor, other, p384;
    @BeforeClass public static void ephemeralFixtures() throws Exception {
        anchor=generate("secp256r1"); other=generate("secp256r1"); p384=generate("secp384r1");
        Arrays.fill(BUNDLE,(byte)0x6c);
    }
    private static KeyPair generate(String curve) throws Exception {
        KeyPairGenerator kg=KeyPairGenerator.getInstance("EC");
        kg.initialize(new ECGenParameterSpec(curve));
        return kg.generateKeyPair(); // no test private keys are persisted.
    }
    private static String repeat(String s,int n) {
        StringBuilder b=new StringBuilder();
        for(int i=0;i<n;i++) b.append(s);
        return b.toString();
    }
    private static String sha(byte[] b) throws Exception {
        byte[] hashed=MessageDigest.getInstance("SHA-256").digest(b);
        StringBuilder s=new StringBuilder();
        for(byte v:hashed) s.append(String.format("%02x",v & 255));
        return s.toString();
    }
    private static String quote(String v) { return "\"" + v + "\""; }
    private static Map<String,String> fields() throws Exception {
        Map<String,String> p=new LinkedHashMap<>();
        p.put("protocol","1"); p.put("applicationId",quote(OtaManifestVerifier.APPLICATION_ID));
        p.put("channel",quote(OtaManifestVerifier.CHANNEL)); p.put("dataSchema","2");
        p.put("revision","7"); p.put("version",quote("1.4.0")); p.put("commit",quote(COMMIT));
        p.put("nativeMin","5"); p.put("nativeMax","5"); p.put("issuedAt",Long.toString(NOW-60));
        p.put("expiresAt",Long.toString(NOW+3600)); p.put("url",quote(URL));
        p.put("bytes",Integer.toString(BUNDLE.length)); p.put("sha256",quote(sha(BUNDLE)));
        p.put("plainSha256",quote(repeat("b",64))); p.put("checksumV4",quote(repeat("f",512)));
        p.put("sessionKey",quote(V4_SESSION)); return p;
    }
    private static String json(Map<String,String> fields) {
        StringBuilder s=new StringBuilder("{"); boolean first=true;
        for(Map.Entry<String,String> e:fields.entrySet()){
            if(!first)s.append(',');
            s.append(quote(e.getKey())).append(':').append(e.getValue()); first=false;
        }
        return s.append('}').toString();
    }
    private static byte[] utf8(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    private static String b64(byte[] b) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
    }
    private static byte[] envelope(byte[] payload,byte[] signature) {
        return utf8("{\"payload\":"+quote(b64(payload))+",\"signature\":"+quote(b64(signature))+"}");
    }
    private static byte[] sign(byte[] payload,KeyPair key) throws Exception {
        Signature signer=Signature.getInstance("SHA256withECDSA");
        signer.initSign(key.getPrivate()); signer.update(payload); return signer.sign();
    }
    private static byte[] signed(String payload) throws Exception {
        byte[] bytes=utf8(payload); return envelope(bytes,sign(bytes,anchor));
    }
    private static OtaManifestVerifier.Manifest verify(byte[] e) throws Exception {
        return OtaManifestVerifier.verify(e,anchor.getPublic(),NATIVE,6,NOW);
    }
    private static byte[] changed(String field,String raw) throws Exception {
        Map<String,String> p=fields(); p.put(field,raw); return signed(json(p));
    }
    private static void rejects(String field,String raw) throws Exception {
        byte[] e=changed(field,raw);
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(e));
    }

    @Test public void acceptsAuthenticCurrentCompatibleManifest() throws Exception {
        OtaManifestVerifier.Manifest m=verify(signed(json(fields())));
        assertEquals(7,m.revision); assertEquals(URL,m.url); assertEquals(BUNDLE.length,m.bytes);
        assertEquals(sha(BUNDLE),m.sha256); assertEquals(5,m.nativeMin); assertEquals(5,m.nativeMax);
        assertEquals(V4_SESSION,m.sessionKey); assertEquals("1.4.0",m.version);
        OtaManifestVerifier.verifyEncryptedBundle(new ByteArrayInputStream(BUNDLE),m);
    }

    @Test public void exactPayloadWhitespaceIsSigned() throws Exception {
        String p=json(fields()); String withSpaces=p.substring(0,1)+"\n  "+p.substring(1);
        byte[] signedOriginal=envelope(utf8(withSpaces),sign(utf8(p),anchor));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(signedOriginal));
        assertEquals(7,verify(signed(withSpaces)).revision);
    }

    @Test public void verifiesNativeTrustAnchorWithoutAnyManifestKey() throws Exception {
        String spki=b64(anchor.getPublic().getEncoded());
        assertEquals(anchor.getPublic(),OtaManifestVerifier.decodeNativeAnchor(spki));
        assertThrows(OtaManifestVerifier.Rejected.class,()->OtaManifestVerifier.decodeNativeAnchor(""));
        assertThrows(OtaManifestVerifier.Rejected.class,()->OtaManifestVerifier.decodeNativeAnchor(b64(p384.getPublic().getEncoded())));
        byte[] valid=signed(json(fields()));
        assertThrows(OtaManifestVerifier.Rejected.class,()->OtaManifestVerifier.verify(valid,null,NATIVE,6,NOW));
        assertThrows(OtaManifestVerifier.Rejected.class,()->OtaManifestVerifier.verify(valid,other.getPublic(),NATIVE,6,NOW));
        assertThrows(OtaManifestVerifier.Rejected.class,()->OtaManifestVerifier.verify(valid,p384.getPublic(),NATIVE,6,NOW));
    }

    @Test public void rejectsAlteredPayloadEvenIfStillWellFormed() throws Exception {
        byte[] original=utf8(json(fields()));
        byte[] tampered=utf8(json(fields()).replace("\"nativeMax\":5","\"nativeMax\":6"));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(tampered,sign(original,anchor))));
    }

    @Test public void rejectsAlteredAndTrailingSignatureBytes() throws Exception {
        byte[] p=utf8(json(fields())), sig=sign(p,anchor);
        byte[] tampered=sig.clone(); tampered[tampered.length-1]^=1;
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(p,tampered)));
        byte[] trailing=Arrays.copyOf(sig,sig.length+1);
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(p,trailing)));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(p,new byte[]{0x30,6,2,1,0,2,1,1})));
    }

    @Test public void rejectsSignatureFromOtherP256Key() throws Exception {
        byte[] p=utf8(json(fields()));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(p,sign(p,other))));
    }

    @Test public void rejectsDuplicateAndUnknownManifestFieldsEvenWhenSigned() throws Exception {
        String p=json(fields());
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(signed(p.substring(0,p.length()-1)+",\"revision\":8}")));
        rejects("unexpected","1");
        Map<String,String> missing=fields(); missing.remove("sha256");
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(signed(json(missing))));
    }

    @Test public void rejectsDuplicateAndUnknownEnvelopeFields() throws Exception {
        byte[] p=utf8(json(fields())),sig=sign(p,anchor);
        String e=new String(envelope(p,sig),StandardCharsets.UTF_8);
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e.substring(0,e.length()-1)+",\"payload\":\"Aw\"}")));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e.substring(0,e.length()-1)+",\"key\":\"Aw\"}")));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e+"{}")));
    }

    @Test public void rejectsMalformedAndNoncanonicalBase64url() throws Exception {
        byte[] p=utf8(json(fields())),sig=sign(p,anchor);
        String e=new String(envelope(p,sig),StandardCharsets.UTF_8);
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e.replace(b64(p),b64(p)+"="))));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e.replace(b64(p),"!"))));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(utf8(e.replace(b64(sig),b64(sig)+"="))));
    }

    @Test public void rejectsNoncanonicalAndOverflowIntegerSyntax() throws Exception {
        rejects("revision","07"); rejects("revision","7.0"); rejects("revision","-7");
        rejects("revision","7e0"); rejects("revision",quote("7"));
        rejects("revision","9223372036854775808");
        rejects("revision","true");
    }

    @Test public void rejectsMalformedUtf8AndJsonEscapes() throws Exception {
        byte[] raw={(byte)0xc3,(byte)0x28};
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(raw,sign(raw,anchor))));
        rejects("channel","\"side\\u006coad\"");
        rejects("channel","[\"sideload\"]");
    }

    @Test public void rejectsOversizedInputs() throws Exception {
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->verify(new byte[OtaManifestVerifier.MAX_ENVELOPE_BYTES+1]));
        byte[] payload=utf8(repeat(" ",OtaManifestVerifier.MAX_PAYLOAD_BYTES+1));
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(envelope(payload,sign(payload,anchor))));
    }

    @Test public void rejectsProtocolAppChannelAndSchemaMismatch() throws Exception {
        rejects("protocol","2"); rejects("applicationId",quote("dev.example.other"));
        rejects("channel",quote("play")); rejects("dataSchema","3");
    }

    @Test public void rejectsRevisionRollbackAndReplay() throws Exception {
        byte[] valid=signed(json(fields()));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verify(valid,anchor.getPublic(),NATIVE,7,NOW));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verify(valid,anchor.getPublic(),NATIVE,8,NOW));
        rejects("revision","0");
    }

    @Test public void rejectsMissingOrInvalidNativeContext() throws Exception {
        byte[] valid=signed(json(fields()));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verify(valid,anchor.getPublic(),0,0,NOW));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verify(valid,anchor.getPublic(),5,-1,NOW));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verify(valid,anchor.getPublic(),5,0,0));
    }

    @Test public void rejectsNativeIncompatibleRange() throws Exception {
        rejects("nativeMin","6"); rejects("nativeMax","4");
        rejects("nativeMin","0"); rejects("nativeMax","2147483648");
        Map<String,String> p=fields(); p.put("nativeMin","6"); p.put("nativeMax","7");
        assertThrows(OtaManifestVerifier.Rejected.class,()->verify(signed(json(p))));
        p.put("nativeMin","4"); assertEquals(4,verify(signed(json(p))).nativeMin);
    }

    @Test public void rejectsExpiredFutureOrOverlongManifest() throws Exception {
        rejects("expiresAt",Long.toString(NOW));
        rejects("expiresAt",Long.toString(NOW-1));
        rejects("issuedAt",Long.toString(NOW+301));
        rejects("issuedAt","0");
        rejects("expiresAt",Long.toString(NOW+OtaManifestVerifier.MAX_VALIDITY_SECONDS+1));
        rejects("expiresAt","9223372036854775807");
    }

    @Test public void rejectsRedirectAndUrlConfusionBeforeNetwork() throws Exception {
        for(String url:new String[]{
            URL.replace("https:","http:"),
            URL.replace("github.com","github.com.evil.test"),
            URL.replace("github.com","github.com@evil.test"),
            URL.replace("github.com","github.com:443"),
            URL.replace("github.com","GITHUB.COM"),
            URL.replace("PhotoLayra/releases","Other/releases"),
            URL.replace("ota-v1.4.0-r7-abababababab","latest"),
            URL.replace("PhotoLayra-ota-1.4.0-r7.zip.enc","../file.zip"),
            URL+"?next=evil", URL+"#f",URL+"%2f",URL.replace("r7","r6")
        }) rejects("url",quote(url));
    }

    @Test public void rejectsVersionOrCommitNotMatchingCanonicalTag() throws Exception {
        rejects("version",quote("1.4.1")); rejects("version",quote("01.4.0"));
        rejects("version",quote("1.4.0-beta")); rejects("commit",quote("c"+COMMIT.substring(1)));
        rejects("commit",quote(COMMIT.toUpperCase()));
    }

    @Test public void rejectsInvalidBundleBoundsAndDigests() throws Exception {
        rejects("bytes","0"); rejects("bytes","15"); rejects("bytes","17");
        rejects("bytes",Long.toString(OtaManifestVerifier.MAX_ENCRYPTED_BYTES+16));
        rejects("sha256",quote(repeat("g",64))); rejects("sha256",quote(repeat("a",63)));
        rejects("plainSha256",quote(repeat("a",65))); rejects("checksumV4",quote(repeat("z",512)));
        rejects("checksumV4",quote(repeat("f",511)));
    }

    @Test public void rejectsMalformedCapgoV4SessionKey() throws Exception {
        rejects("sessionKey",quote("not-a-capgo-session"));
        rejects("sessionKey",quote(V4_SESSION.replace(":","")));
        rejects("sessionKey",quote(V4_SESSION.replace(":","::")));
        rejects("sessionKey",quote(V4_SESSION.replace("=","")));
        rejects("sessionKey",quote(V4_SESSION.substring(0,V4_SESSION.length()-1)+"!"));
        rejects("sessionKey",quote(Base64.getEncoder().encodeToString(new byte[15])+":"+Base64.getEncoder().encodeToString(new byte[256])));
        rejects("sessionKey",quote(Base64.getEncoder().encodeToString(new byte[16])+":"+Base64.getEncoder().encodeToString(new byte[128])));
    }

    @Test public void rejectsTruncatedOversizedOrCorruptedEncryptedBundle() throws Exception {
        OtaManifestVerifier.Manifest m=verify(signed(json(fields())));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verifyEncryptedBundle(new ByteArrayInputStream(Arrays.copyOf(BUNDLE,31)),m));
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verifyEncryptedBundle(new ByteArrayInputStream(Arrays.copyOf(BUNDLE,33)),m));
        byte[] altered=BUNDLE.clone(); altered[0]^=1;
        assertThrows(OtaManifestVerifier.Rejected.class,
          ()->OtaManifestVerifier.verifyEncryptedBundle(new ByteArrayInputStream(altered),m));
    }
}
