package dev.osmanjimenez.lumaplexa.ota;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginHandle;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import dev.osmanjimenez.lumaplexa.BuildConfig;
import ee.forgr.capacitor_updater.BundleInfo;
import ee.forgr.capacitor_updater.CapacitorUpdaterPlugin;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native-only verified OTA facade; compiled in explicit OTA flavor only.
 * WebView cannot supply a URL, local path, key, checksum or arbitrary bundle ID.
 * Capgo’s patched local-only installer independently verifies and stages the
 * exact encrypted file; reload remains guarded by the app's project flush UI.
 */
@CapacitorPlugin(name="PhotoLayraOta")
public final class PhotoLayraOtaPlugin extends Plugin {
    private static final ExecutorService SERIAL=Executors.newSingleThreadExecutor();
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final long OFFER_MS=5L*60L*1000L;
    private static final String PREFS="photolayra_ota_ledger_v1";

    private volatile OtaTransport transport=new OtaTransport();
    private PublicKey anchor;
    private OtaRevisionLedger ledger;
    private volatile boolean enabled, destroyed;
    private Offer offer;

    private static final class Offer {
        final OtaManifestVerifier.Manifest manifest;
        final String token;
        final long createdElapsed;
        Offer(OtaManifestVerifier.Manifest manifest){
            this.manifest=manifest;byte[] random=new byte[32];RANDOM.nextBytes(random);
            token=Base64.getUrlEncoder().withoutPadding().encodeToString(random);
            createdElapsed=SystemClock.elapsedRealtime();
        }
    }

    @Override public void load() {
        if(!BuildConfig.PHOTOLAYRA_OTA_ENABLED)return;
        try {
            anchor=OtaManifestVerifier.decodeNativeAnchor(BuildConfig.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY);
            ledger=new OtaRevisionLedger(new AndroidPersistence(getContext()));
            ledger.state(); // fail closed on corrupt or unreadable native ledger
            enabled=true;
        } catch(Exception ignored) { enabled=false; }
    }

    // Native androidTest only, gated in build and never annotated or JS exposed.
    void setFixtureConnector(OtaTransport.Connector connector) {
        if(!BuildConfig.PHOTOLAYRA_OTA_FIXTURE)throw new SecurityException("OTA fixtures disabled");
        if(connector==null)throw new IllegalArgumentException("fixture connector required");
        transport=new OtaTransport(connector);
    }

    @Override protected void handleOnDestroy() {
        destroyed=true;
        SERIAL.execute(()->offer=null);
        super.handleOnDestroy();
    }

    @PluginMethod public void status(PluginCall call) {
        if(!empty(call)){rejectInput(call);return;}
        SERIAL.execute(()->{
            if(!enabled){call.resolve(new JSObject().put("enabled",false).put("revision",0).put("pending",false));return;}
            try {
                capgo();
                OtaRevisionLedger.State state=reconcile();
                JSObject result=new JSObject().put("enabled",true).put("revision",state.confirmed)
                        .put("version",BuildConfig.VERSION_NAME).put("pending",!state.scheduledId.isEmpty())
                        .put("quarantined",state.reserved>state.confirmed);
                if(!state.scheduledId.isEmpty())result.put("scheduledRevision",state.scheduledRevision)
                        .put("activationRequested",capgo().photoLayraPendingLocal(state.scheduledId));
                call.resolve(result);
            }catch(Exception e){
                call.resolve(new JSObject().put("enabled",false).put("revision",0)
                        .put("pending",false).put("reason","OTA_STATE_UNAVAILABLE"));
            }
        });
    }

    @PluginMethod public void check(PluginCall call) {
        if(!empty(call)){rejectInput(call);return;}
        SERIAL.execute(()->{
            offer=null;
            if(!enabled||destroyed){unavailable(call,"OTA_DISABLED");return;}
            try {
                capgo();
                OtaRevisionLedger.State state=reconcile();
                if(!state.scheduledId.isEmpty()){unavailable(call,"OTA_PENDING_RESTART");return;}
                // No URL, credential, trust anchor or other data crosses from JS.
                byte[] envelope=transport.fetchManifest();
                OtaManifestVerifier.Manifest manifest=OtaManifestVerifier.verify(envelope,anchor,
                        BuildConfig.VERSION_CODE,state.floor(),System.currentTimeMillis()/1000L);
                if(manifest.revision>OtaRevisionLedger.MAX_JS_REVISION)
                    throw new OtaManifestVerifier.Rejected("revision unsafe for UI");
                if(destroyed){unavailable(call,"OTA_DISABLED");return;}
                offer=new Offer(manifest);
                call.resolve(new JSObject().put("available",true).put("version",manifest.version)
                        .put("revision",manifest.revision).put("bytes",manifest.bytes).put("token",offer.token));
            } catch(OtaManifestVerifier.Rejected e){
                fixtureDiagnostic("check",e);
                unavailable(call,"OTA_NO_COMPATIBLE_SIGNED_UPDATE");
            } catch(Exception e){unavailable(call,"OTA_CHECK_FAILED");}
        });
    }

    @PluginMethod public void downloadAndSchedule(PluginCall call) {
        // Accept precisely a token and integer revision. Reject extra URL/path/key
        // fields rather than interpreting them or passing them to another plugin.
        Object rawRevision=call.getData()==null?null:call.getData().opt("revision");
        Long revision=rawRevision instanceof Integer||rawRevision instanceof Long?((Number)rawRevision).longValue():null;
        String token=call.getString("token");
        if(call.getData()==null||call.getData().length()!=2||token==null||token.length()!=43
                ||revision==null||revision<1||revision>OtaRevisionLedger.MAX_JS_REVISION){
            rejectInput(call);return;
        }
        SERIAL.execute(()->{
            if(!enabled||destroyed){call.reject("Actualizaciones en vivo no disponibles.","OTA_DISABLED");return;}
            Offer selected=offer;offer=null; // one use, even after failure
            OtaRevisionLedger.State prior=null;
            File staged=null;
            boolean installedCandidate=false;
            try {
                if(selected==null||selected.manifest.revision!=revision
                        ||!java.security.MessageDigest.isEqual(
                                selected.token.getBytes(java.nio.charset.StandardCharsets.US_ASCII),
                                token.getBytes(java.nio.charset.StandardCharsets.US_ASCII))
                        ||SystemClock.elapsedRealtime()-selected.createdElapsed>OFFER_MS)
                    throw new IOException("invalid update offer");
                OtaManifestVerifier.Manifest m=selected.manifest;
                long now=System.currentTimeMillis()/1000L;
                if(now<1||m.expiresAt<=now||m.issuedAt>now&&m.issuedAt-now>300L)
                    throw new IOException("expired update offer");
                OtaRevisionLedger.State state=reconcile();
                if(revision<=state.floor()||!state.scheduledId.isEmpty())
                    throw new IOException("update no longer eligible");
                CapacitorUpdaterPlugin capgo=capgo();
                File dir=privateStagingDirectory();
                staged=transport.stageEncryptedBundle(m,dir);
                // Download may cross manifest expiry; never stage an expired offer.
                if(destroyed||m.expiresAt<=System.currentTimeMillis()/1000L)
                    throw new IOException("update offer expired before staging");
                prior=ledger.reserve(revision); // synchronous durable reservation BEFORE installation
                BundleInfo installed=capgo.photoLayraInstallLocal(staged,m.url,m.version+"+ota."+m.revision,
                        m.sessionKey,m.checksumV4,m.sha256,m.plainSha256,m.bytes);
                if(installed==null||installed.getId()==null)throw new IOException("local install failed");
                String id=installed.getId();
                installedCandidate=true;
                ledger.attach(revision,id); // persist authentic local candidate before commit
                ledger.confirm(revision,id); // high-water advances after successful native install
                // Never set Capgo next here; user may still be editing. Activation
                // is a distinct, explicit action after frontend Store.flush/close.
                call.resolve(new JSObject().put("scheduled",true).put("revision",revision));
            } catch(Exception e) {
                fixtureDiagnostic("prepare",e);
                // If candidate install succeeded, keep reserved state even if
                // persistence failed; reconcile local record or quarantine revision.
                if(prior!=null&&!installedCandidate)try{ledger.abandonBeforeSchedule(revision,prior);}catch(Exception ignored){}
                call.reject("No se pudo preparar la actualización firmada. Vuelve a buscar actualizaciones.","OTA_PREPARE_FAILED");
            } finally {
                if(staged!=null)try{Files.deleteIfExists(staged.toPath());}catch(IOException ignored){}
            }
        });
    }

    // Called only by the restart CTA after the frontend has flushed/closed its
    // project. No supplied ID: use only the authenticated durable staged record.
    // Once this explicitly sets Capgo next, frontend immediately calls local reload().
    @PluginMethod public void activate(PluginCall call) {
        if(!empty(call)){rejectInput(call);return;}
        SERIAL.execute(()->{
            if(!enabled||destroyed){call.reject("Actualizaciones en vivo no disponibles.","OTA_DISABLED");return;}
            try{
                OtaRevisionLedger.State state=reconcile();
                if(state.scheduledId.isEmpty())throw new IOException("no verified staged update");
                CapacitorUpdaterPlugin capgo=capgo();
                if(!capgo.photoLayraInstalledLocal(state.scheduledId))
                    throw new IOException("verified local bundle unavailable");
                if(!capgo.photoLayraPendingLocal(state.scheduledId)&&
                        !capgo.photoLayraScheduleLocal(state.scheduledId))
                    throw new IOException("local schedule failed");
                call.resolve(new JSObject().put("activated",true).put("revision",state.scheduledRevision));
            }catch(Exception e){
                fixtureDiagnostic("activate",e);
                call.reject("No se pudo activar la actualización preparada.","OTA_ACTIVATE_FAILED");
            }
        });
    }

    private static void fixtureDiagnostic(String stage,Exception e){
        if(!BuildConfig.PHOTOLAYRA_OTA_FIXTURE)return;
        String message=e.getMessage();
        if(message==null)message="";
        message=message.replaceAll("https?://[^ ]+","[url]").replaceAll("[A-Za-z0-9_+/=-]{40,}","[redacted]");
        if(message.length()>200)message=message.substring(0,200);
        android.util.Log.i("PhotoLayraOtaFixture",stage+": "+e.getClass().getSimpleName()+": "+message);
    }

    private OtaRevisionLedger.State reconcile()throws Exception{
        OtaRevisionLedger.State s=ledger.state();
        if(!s.candidateId.isEmpty()&&capgo().photoLayraInstalledLocal(s.candidateId)){
            ledger.confirm(s.reserved,s.candidateId);
            s=ledger.state();
        }
        if(!s.scheduledId.isEmpty()&&!capgo().photoLayraInstalledLocal(s.scheduledId)){
            // Activation, rollback or deletion never decreases confirmed high-water.
            ledger.clearScheduled(s.scheduledId);
            s=ledger.state();
        }
        return s;
    }

    private CapacitorUpdaterPlugin capgo()throws IOException {
        PluginHandle handle=getBridge().getPlugin("CapacitorUpdater");
        if(handle==null||!(handle.getInstance() instanceof CapacitorUpdaterPlugin))
            throw new IOException("local OTA installer unavailable");
        return (CapacitorUpdaterPlugin)handle.getInstance();
    }

    private File privateStagingDirectory()throws IOException {
        File root=getContext().getNoBackupFilesDir().getCanonicalFile();
        File dir=new File(root,"photolayra-ota-stage");
        Files.createDirectories(dir.toPath());
        if(!dir.getCanonicalFile().equals(dir)||!dir.getCanonicalFile().getParentFile().equals(root)
                ||!Files.isDirectory(dir.toPath(),LinkOption.NOFOLLOW_LINKS))
            throw new IOException("private OTA staging unavailable");
        // Serialized across plugin instances. Recover stale unconsumed temp files
        // from interrupted processes; no user files or arbitrary paths affected.
        File[] stale=dir.listFiles();
        if(stale==null)throw new IOException("private OTA staging unavailable");
        for(File file:stale)if(file.getName().matches("photolayra-r[0-9]+-[A-Za-z0-9_-]+\\.zip\\.enc")
                &&!Files.isDirectory(file.toPath(),LinkOption.NOFOLLOW_LINKS))
            Files.deleteIfExists(file.toPath());
        return dir;
    }

    private static boolean empty(PluginCall call){return call.getData()!=null&&call.getData().length()==0;}
    private static void rejectInput(PluginCall call){call.reject("Solicitud de actualización no válida.","OTA_INVALID_REQUEST");}
    private static void unavailable(PluginCall call,String reason){
        call.resolve(new JSObject().put("available",false).put("reason",reason));
    }

    private static final class AndroidPersistence implements OtaRevisionLedger.Persistence {
        private final SharedPreferences prefs;
        private boolean poisoned; // commit(false) can mutate memory without durability
        AndroidPersistence(Context context){prefs=context.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}
        @Override public OtaRevisionLedger.State read()throws IOException{
            if(poisoned)throw new IOException("OTA ledger persistence uncertain");
            try{return new OtaRevisionLedger.State(prefs.getLong("confirmed",0),prefs.getLong("reserved",0),
                    prefs.getString("candidateId",""),prefs.getLong("scheduledRevision",0),prefs.getString("scheduledId",""));}
            catch(RuntimeException e){throw new IOException("OTA ledger unreadable",e);}
        }
        @Override public void commit(OtaRevisionLedger.State state)throws IOException{
            if(poisoned)throw new IOException("OTA ledger persistence uncertain");
            if(!prefs.edit().putLong("confirmed",state.confirmed).putLong("reserved",state.reserved)
                    .putString("candidateId",state.candidateId).putLong("scheduledRevision",state.scheduledRevision)
                    .putString("scheduledId",state.scheduledId).commit()){
                poisoned=true;
                throw new IOException("OTA ledger persistence failed");
            }
        }
    }
}
