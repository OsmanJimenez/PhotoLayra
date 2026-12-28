package dev.osmanjimenez.lumaplexa.ota;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.Collections;
import java.util.HashSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Offline, fail-closed verifier for PhotoLayra's signed OTA manifest.
 * No network, Android bridge, key retrieval, or installer is exposed.
 * Production trust anchors and monotonic state MUST originate in native code,
 * not a downloaded manifest, WebView, or JavaScript.
 */
public final class OtaManifestVerifier {
    public static final long MAX_ENCRYPTED_BYTES = 10L * 1024L * 1024L;
    public static final int MAX_ENVELOPE_BYTES = 32 * 1024;
    public static final int MAX_PAYLOAD_BYTES = 8 * 1024;
    public static final String APPLICATION_ID = "dev.osmanjimenez.lumaplexa";
    public static final String CHANNEL = "sideload";
    public static final int DATA_SCHEMA = 2;
    public static final long MAX_VALIDITY_SECONDS = 30L * 86400L;
    private static final long MAX_FUTURE_SKEW_SECONDS = 300L;
    private static final String RELEASE_ROOT =
            "https://github.com/OsmanJimenez/PhotoLayra/releases/download/";
    private static final Pattern BASE64URL = Pattern.compile("[A-Za-z0-9_-]+");
    private static final Pattern VERSION =
            Pattern.compile("(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})");
    private static final Pattern HEX40 = Pattern.compile("[0-9a-f]{40}");
    private static final Pattern HEX64 = Pattern.compile("[0-9a-f]{64}");
    private static final Pattern HEX512 = Pattern.compile("[0-9a-f]{512}");
    private static final Set<String> FIELDS = Collections.unmodifiableSet(new HashSet<>(Arrays.asList("protocol", "applicationId", "channel",
            "revision", "version", "commit", "nativeMin", "nativeMax", "dataSchema",
            "issuedAt", "expiresAt", "url", "bytes", "sha256", "plainSha256",
            "checksumV4", "sessionKey")));

    private OtaManifestVerifier() {}

    public static final class Rejected extends Exception {
        public Rejected(String reason) { super(reason); }
        public Rejected(String reason, Throwable cause) { super(reason, cause); }
    }

    public static final class Manifest {
        public final String version, commit, url, sha256, plainSha256, checksumV4, sessionKey;
        public final long revision, issuedAt, expiresAt, bytes;
        public final int nativeMin, nativeMax;
        private Manifest(Map<String, Object> p) throws Rejected {
            version = str(p, "version"); commit = str(p, "commit"); url = str(p, "url");
            sha256 = str(p, "sha256"); plainSha256 = str(p, "plainSha256");
            checksumV4 = str(p, "checksumV4"); sessionKey = str(p, "sessionKey");
            revision = num(p, "revision"); issuedAt = num(p, "issuedAt");
            expiresAt = num(p, "expiresAt"); bytes = num(p, "bytes");
            nativeMin = nativeCode(p, "nativeMin"); nativeMax = nativeCode(p, "nativeMax");
        }
    }

    /**
     * Parse a bounded detached-signature envelope, authenticate exact payload bytes,
     * and validate protocol, native compatibility, temporal and URL restrictions.
     * highestAcceptedRevision is a native persistent high-water mark; do not advance
     * it until this manifest has passed the separate encrypted-bundle verification
     * and native staging transaction.
     */
    public static Manifest verify(byte[] envelope, PublicKey nativeAnchor,
            int runningNativeBuild, long highestAcceptedRevision, long nowEpochSeconds)
            throws Rejected {
        if (runningNativeBuild < 1 || highestAcceptedRevision < 0 || nowEpochSeconds < 1)
            throw new Rejected("invalid native context");
        try {
            ECPublicKey anchor = requireP256(nativeAnchor);
            Map<String, Object> wrapper = parse(envelope, MAX_ENVELOPE_BYTES);
            if (!wrapper.keySet().equals(new HashSet<>(Arrays.asList("payload", "signature"))))
                throw new Rejected("invalid envelope fields");
            byte[] payload = canonicalBase64(str(wrapper, "payload"), MAX_PAYLOAD_BYTES);
            byte[] sig = canonicalBase64(str(wrapper, "signature"), 72);
            validateDer(sig, anchor.getParams().getOrder());
            Signature verifier = Signature.getInstance("SHA256withECDSA");
            verifier.initVerify(anchor);
            verifier.update(payload);
            if (!verifier.verify(sig)) throw new Rejected("manifest signature invalid");

            Map<String, Object> fields = parse(payload, MAX_PAYLOAD_BYTES);
            if (!fields.keySet().equals(FIELDS)) throw new Rejected("invalid payload fields");
            if (num(fields, "protocol") != 1 || num(fields, "dataSchema") != DATA_SCHEMA
                    || !APPLICATION_ID.equals(str(fields, "applicationId"))
                    || !CHANNEL.equals(str(fields, "channel")))
                throw new Rejected("incompatible manifest protocol, app, channel, or schema");
            Manifest m = new Manifest(fields);
            if (m.revision <= highestAcceptedRevision || m.revision < 1)
                throw new Rejected("revision is not newer");
            if (m.nativeMin > m.nativeMax || runningNativeBuild < m.nativeMin
                    || runningNativeBuild > m.nativeMax)
                throw new Rejected("native build incompatible");
            if (m.issuedAt < 1 || m.expiresAt <= m.issuedAt
                    || m.expiresAt - m.issuedAt > MAX_VALIDITY_SECONDS
                    || m.issuedAt > nowEpochSeconds
                      && m.issuedAt - nowEpochSeconds > MAX_FUTURE_SKEW_SECONDS
                    || m.expiresAt <= nowEpochSeconds)
                throw new Rejected("manifest outside validity period");
            if (!VERSION.matcher(m.version).matches() || !HEX40.matcher(m.commit).matches())
                throw new Rejected("invalid immutable version or commit");
            String suffix = m.version + "-r" + m.revision;
            String tag = "ota-v" + suffix + "-" + m.commit.substring(0, 12);
            String expectedUrl = RELEASE_ROOT + tag + "/PhotoLayra-ota-" + suffix + ".zip.enc";
            if (!expectedUrl.equals(m.url)) throw new Rejected("bundle URL not pinned");
            if (m.bytes < 16 || m.bytes % 16 != 0 || m.bytes > MAX_ENCRYPTED_BYTES
                    || !HEX64.matcher(m.sha256).matches()
                    || !HEX64.matcher(m.plainSha256).matches()
                    || !HEX512.matcher(m.checksumV4).matches()
                    || !validSessionKey(m.sessionKey))
                throw new Rejected("invalid encrypted bundle metadata");
            return m;
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new Rejected("manifest cryptographic verification failed", e);
        }
    }

    /**
     * Decode a native-provisioned (SPKI) EC public key. Never load it from an update.
     * Canonical base64url with no padding; reject missing/malformed or non-P256 keys.
     */
    public static PublicKey decodeNativeAnchor(String encodedSpki) throws Rejected {
        try {
            return requireP256(KeyFactory.getInstance("EC").generatePublic(
                    new X509EncodedKeySpec(canonicalBase64(encodedSpki, 256))));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new Rejected("invalid native trust anchor", e);
        }
    }

    /**
     * Verify bytes streamed from the independently bounded staging file, before
     * exposing them to any updater. This does NOT decrypt, unzip, verify Capgo's
     * RSA trust anchor, accept redirects, commit anti-rollback state, or activate.
     */
    public static void verifyEncryptedBundle(InputStream input, Manifest manifest)
            throws IOException, Rejected {
        if (input == null || manifest == null) throw new Rejected("missing bundle");
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[8192];
            long remaining = manifest.bytes;
            while (remaining > 0) {
                int count = input.read(buf, 0, (int)Math.min(buf.length, remaining));
                if (count < 0) throw new Rejected("encrypted bundle truncated");
                if (count == 0) {
                    int one = input.read();
                    if (one < 0) throw new Rejected("encrypted bundle truncated");
                    digest.update((byte)one);
                    remaining--;
                } else {
                    digest.update(buf, 0, count);
                    remaining -= count;
                }
            }
            if (input.read() != -1) throw new Rejected("encrypted bundle exceeds signed length");
            if (!MessageDigest.isEqual(digest.digest(), hex(manifest.sha256)))
                throw new Rejected("encrypted bundle digest mismatch");
        } catch (GeneralSecurityException e) {
            throw new Rejected("bundle verification unavailable", e);
        }
    }

    private static byte[] hex(String s) {
        byte[] out = new byte[s.length()/2];
        for (int i = 0; i < out.length; i++)
            out[i] = (byte)Integer.parseInt(s.substring(i*2, i*2+2), 16);
        return out;
    }

    private static ECPublicKey requireP256(PublicKey key)
            throws GeneralSecurityException, Rejected {
        if (!(key instanceof ECPublicKey)) throw new Rejected("missing P-256 native anchor");
        ECPublicKey ec = (ECPublicKey)key;
        ECParameterSpec x = ec.getParams();
        AlgorithmParameters params = AlgorithmParameters.getInstance("EC");
        params.init(new ECGenParameterSpec("secp256r1"));
        ECParameterSpec y = params.getParameterSpec(ECParameterSpec.class);
        if (x == null || !(x.getCurve().getField() instanceof ECFieldFp)
                || !x.getCurve().equals(y.getCurve())
                || !x.getGenerator().equals(y.getGenerator())
                || !x.getOrder().equals(y.getOrder()) || x.getCofactor() != y.getCofactor())
            throw new Rejected("native anchor is not P-256");
        return ec;
    }

    // ECDSA P-256 DER signatures consist of a definite-length SEQUENCE of exactly
    // two minimally encoded, positive INTEGERs in [1, n-1]. Reject trailing data.
    private static void validateDer(byte[] sig, BigInteger order) throws Rejected {
        if (sig.length < 8 || sig.length > 72 || sig[0] != 0x30
                || (sig[1] & 255) != sig.length - 2)
            throw new Rejected("invalid DER signature");
        int cursor = 2;
        for (int j = 0; j < 2; j++) {
            if (cursor + 2 > sig.length || sig[cursor++] != 0x02)
                throw new Rejected("invalid DER integer");
            int n = sig[cursor++] & 255;
            if (n < 1 || n > 33 || n > sig.length-cursor
                    || (sig[cursor] & 128) != 0
                    || n > 1 && sig[cursor] == 0 && (sig[cursor+1] & 128) == 0)
                throw new Rejected("invalid DER integer encoding");
            byte[] v = new byte[n];
            System.arraycopy(sig, cursor, v, 0, n);
            BigInteger integer = new BigInteger(v);
            if (integer.signum() <= 0 || integer.compareTo(order) >= 0)
                throw new Rejected("invalid DER integer range");
            cursor += n;
        }
        if (cursor != sig.length) throw new Rejected("trailing DER data");
    }

    // Capgo CLI V4 generateSessionKey: 16-byte IV + ":" + RSA-2048 private-
    // encrypted 16-byte AES session key. Both are standard padded base64 values.
    // Its V4 checksum is exactly 256 bytes of RSA output (512 lowercase hex).
    private static boolean validSessionKey(String s) {
        if (s.length() != 24 + 1 + 344 || s.charAt(24) != ':') return false;
        return paddedBase64Of(s.substring(0,24),16)
                && paddedBase64Of(s.substring(25),256);
    }

    private static boolean paddedBase64Of(String s, int expected) {
        try {
            byte[] bytes = Base64.getDecoder().decode(s);
            return bytes.length == expected && Base64.getEncoder().encodeToString(bytes).equals(s);
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static byte[] canonicalBase64(String s, int max) throws Rejected {
        if (s == null || s.length() > ((max * 4 + 2) / 3) || !BASE64URL.matcher(s).matches())
            throw new Rejected("invalid base64url");
        try {
            byte[] bytes = Base64.getUrlDecoder().decode(s);
            if (bytes.length < 1 || bytes.length > max
                    || !Base64.getUrlEncoder().withoutPadding().encodeToString(bytes).equals(s))
                throw new Rejected("noncanonical base64url");
            return bytes;
        } catch (IllegalArgumentException e) {
            throw new Rejected("invalid base64url", e);
        }
    }

    private static int nativeCode(Map<String, Object> m, String key) throws Rejected {
        long v = num(m, key);
        if (v < 1 || v > Integer.MAX_VALUE) throw new Rejected("invalid native build code");
        return (int)v;
    }

    private static String str(Map<String, Object> m, String key) throws Rejected {
        Object v = m.get(key);
        if (!(v instanceof String)) throw new Rejected("missing or invalid string field: " + key);
        return (String)v;
    }

    private static long num(Map<String, Object> m, String key) throws Rejected {
        Object v = m.get(key);
        if (!(v instanceof Long)) throw new Rejected("missing or invalid integer field: " + key);
        return (Long)v;
    }

    // The protocol intentionally allows only flat JSON objects with ASCII literal
    // strings and canonical unsigned integer values. No escapes, arrays, nested
    // values, duplicate keys, coercion, exponent syntax, or trailing text.
    private static Map<String, Object> parse(byte[] bytes, int maximum) throws Rejected {
        if (bytes == null || bytes.length < 2 || bytes.length > maximum)
            throw new Rejected("manifest size invalid");
        final String s;
        try {
            s = StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(bytes)).toString();
        } catch (CharacterCodingException e) { throw new Rejected("invalid manifest UTF-8", e); }
        return new FlatJson(s).object();
    }

    private static final class FlatJson {
        final String s;
        int p;
        FlatJson(String s) { this.s = s; }
        void ws() {
            while (p < s.length()) {
                char c=s.charAt(p);
                if (c==' ' || c=='\n' || c=='\r' || c=='\t') p++;
                else break;
            }
        }
        boolean take(char c) { ws(); if (p<s.length() && s.charAt(p)==c) { p++; return true; } return false; }
        void expect(char c) throws Rejected { if(!take(c)) throw new Rejected("invalid JSON delimiter"); }
        String string() throws Rejected {
            expect('"'); int start=p;
            while(p<s.length()) {
                char c=s.charAt(p++);
                if(c=='"') return s.substring(start,p-1);
                if(c<0x20 || c>0x7e || c=='\\') throw new Rejected("unsupported JSON string encoding");
            }
            throw new Rejected("unterminated JSON string");
        }
        Long integer() throws Rejected {
            ws(); int start=p;
            while(p<s.length() && s.charAt(p)>='0' && s.charAt(p)<='9') p++;
            if(p==start || p-start>19 || p-start>1 && s.charAt(start)=='0')
                throw new Rejected("invalid JSON integer");
            try {return Long.valueOf(s.substring(start,p));}
            catch(NumberFormatException e) {throw new Rejected("JSON integer overflow", e);}
        }
        Map<String,Object> object() throws Rejected {
            Map<String,Object> map=new HashMap<>();
            expect('{');
            if(!take('}')) {
                do {
                    if(map.size()>=32) throw new Rejected("too many manifest fields");
                    String key=string(); expect(':'); ws();
                    Object value=p<s.length() && s.charAt(p)=='"' ? string() : integer();
                    if(map.containsKey(key)) throw new Rejected("duplicate JSON key");
                    map.put(key,value);
                } while(take(','));
                expect('}');
            }
            ws(); if(p!=s.length()) throw new Rejected("trailing JSON data");
            return map;
        }
    }
}
