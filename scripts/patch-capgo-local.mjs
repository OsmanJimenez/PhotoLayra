// Reproducible PhotoLayra native-only local OTA patch, Capgo 9.1.9 (MPL-2.0).
// Modified upstream files remain MPL-2.0: https://github.com/Cap-go/capacitor-updater/tree/05efe99e85c69fd44f07831b0fa6996a3c266fac
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(process.env.CAPGO_PACKAGE_ROOT||'node_modules/@capgo/capacitor-updater');
const android=path.join(root,'android/src/main/java/ee/forgr/capacitor_updater');
const meta=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
if(meta.name!=='@capgo/capacitor-updater'||meta.version!=='9.1.9')throw Error('Unexpected Capgo package');
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
const file=(name)=>path.join(android,name);
const read=(name)=>fs.readFileSync(file(name),'utf8');
const edit=(s,b,a)=>{if(s.split(b).length!==2)throw Error('Expected unique exact Capgo context: '+b.slice(0,80));return s.replace(b,a);};
const hashes={
  'CapgoUpdater.java':{base:'e6acb9732aec7588efde97250896fe8bdd8757621cd79ddad05be8b9fe8e4a9d',final:'b7a9f9947acdb93f9a0aa30843f72a3fcdc2dd8e2b0c7c0aa2bb84a6046779ee'},
  'CapacitorUpdaterPlugin.java':{base:'132ae98e14ad16c14947c985e17001da59d825959e674d2674f983b9d0192fa2',final:'ac154cd2ff78bf9f6284b7a510d644741bbbcd78fd1d318d727b729d8f7a08f6'},
  'PhotoLayraLocalPolicy.java':{final:'0eea33e5aa7ccaad92a4de3c4d1531f6ac0d2f937ff754eec032e9d1f39369b3'},
};
const policy=fs.readFileSync(path.join(here,'PhotoLayraLocalPolicy.java'),'utf8');
if(sha(policy)!==hashes['PhotoLayraLocalPolicy.java'].final)throw Error('Policy source hash drift');
const downHash='bf4cd2892775c80ba0007a3e968e73ceb7cd95f574f5a205813f750017531a32';
if(Object.entries(hashes).every(([name,h])=>fs.existsSync(file(name))&&sha(read(name))===h.final)&&sha(read('DownloadService.java'))===downHash){console.log('Exact PhotoLayra Capgo local-only patch already applied');process.exit(0);}
if(sha(read('CapacitorUpdaterPlugin.java'))!==hashes['CapacitorUpdaterPlugin.java'].base||fs.existsSync(file('PhotoLayraLocalPolicy.java')))throw Error('Capgo local source drift or partial patch');
const result=spawnSync(process.execPath,[path.join(here,'harden-capgo-download.mjs')],{stdio:'inherit',env:{...process.env,CAPGO_PACKAGE_ROOT:root}});
if(result.status!==0)throw Error('Capgo size hardening failed');
if(sha(read('DownloadService.java'))!==downHash||sha(read('CapgoUpdater.java'))!==hashes['CapgoUpdater.java'].base)throw Error('Capgo size policy source drift');
const updaterMethods=String.raw`
    // PhotoLayra local-only native install entry point. No PluginCall and no network.
    // Independent signed manifest validation/high-water is the caller's native responsibility.
    synchronized BundleInfo photoLayraInstallLocal(File staging,String sourceUrl,String version,String sessionKey,
        String checksumV4,String cipherSha,String plainSha,long bytes) throws IOException {
        if (!this.photoLayraLocalOnly || this.context()==null || this.prefs==null ||
                this.documentsDir==null || this.publicKey==null || this.publicKey.isEmpty()) {
            throw new IOException("PhotoLayra native local installation unavailable");
        }
        if (version==null || !version.matches("[0-9]+\\.[0-9]+\\.[0-9]+(?:\\+ota\\.[0-9]+)?") ||
            !this.httpsOnly || !this.builtinMinimum) throw new IOException("Local updater policy mismatch");
        this.requireSessionKeyForEncryptedUpdate(sessionKey);
        this.requireBundleChecksum(checksumV4);
        this.runPreDownloadSecurityGates(sourceUrl,version,null);
        this.runDownloadGate();
        PhotoLayraLocalPolicy.requireDigest(cipherSha);
        PhotoLayraLocalPolicy.requireDigest(plainSha);
        if(checksumV4==null || !checksumV4.matches("[a-f0-9]{512}")) throw new IOException("V4 signed checksum required");
        final CryptoCipher.BundleChecksum signed=CryptoCipher.decryptBundleChecksum(checksumV4,this.publicKey);
        if(!cipherSha.equals(signed.ciphertext)||!plainSha.equals(signed.plain)) {
            throw new IOException("Independent manifest and Capgo V4 digests disagree");
        }
        final Context context=this.context().getApplicationContext();
        final File stage=PhotoLayraLocalPolicy.requireStage(staging,bytes,context.getFilesDir(),
            context.getNoBackupFilesDir(),context.getCacheDir());
        if(this.documentsDir.getUsableSpace()<PhotoLayraLocalPolicy.MAX_CIPHER*2+PhotoLayraLocalPolicy.MAX_EXPANDED) {
            throw new IOException("Insufficient private staging space");
        }
        final BundleInfo existing=this.getBundleInfoByName(version);
        if(existing!=null&&!existing.isUnknown()&&!existing.isDeleted()&&!existing.isErrorStatus()) {
            if (this.photoLayraInstalledLocal(existing.getId()) && plainSha.equals(existing.getChecksum())) return existing;
            throw new IOException("Bundle version already present");
        }
        String id, dest;
        File copied;
        do { id=this.randomString(); } while(this.hasStoredBundleInfo(id)||this.getBundleDirectory(id).exists());
        do {
            dest=this.randomString();
            copied=resolvePathInsideDirectory(this.documentsDir,dest);
        } while(copied.exists());
        boolean reserved=false, copiedVerified=false, success=false;
        try {
            // A fresh private destination avoids races, never mutates the caller's verified stage.
            PhotoLayraLocalPolicy.copyVerified(stage,copied,bytes,cipherSha);
            copiedVerified=true;
            reserved=true;
            if(!this.saveBundleInfo(id,new BundleInfo(id,version,BundleStatus.DOWNLOADING,new Date(),""))) {
                throw new IOException("Cannot reserve local bundle metadata");
            }
            if(!Boolean.TRUE.equals(this.finishDownload(id,dest,version,sessionKey,checksumV4,false,false))) {
                throw new IOException("Local Capgo validation/install failed");
            }
            final BundleInfo bundle=this.getBundleInfo(id);
            if(bundle.getStatus()!=BundleStatus.PENDING||!version.equals(bundle.getVersionName())||
                !plainSha.equals(bundle.getChecksum())||!this.hasRecoveredEntryPoint(id)) {
                throw new IOException("Unexpected local bundle publication");
            }
            // Durable, origin-specific receipt. No bridge next()/set() may manufacture this receipt.
            if(!this.prefs.edit().putString(id+"_photolayra_local",version+":"+plainSha).commit()) {
                throw new IOException("Cannot persist verified local bundle receipt");
            }
            success=true;
            return bundle;
        } finally {
            if(copiedVerified)this.safeDelete(copied);
            if(!success&&reserved) {
                this.prefs.edit().remove(id+"_photolayra_local").commit();
                try { this.delete(id,true,false); } catch(IOException error) { logger.error("Local bundle cleanup failed"); }
            }
        }
    }

    synchronized boolean photoLayraInstalledLocal(String id) {
        if(!this.photoLayraLocalOnly||this.prefs==null||id==null||!id.matches("[0-9A-Za-z]{10}")||
            !this.hasStoredBundleInfo(id)) return false;
        final BundleInfo bundle=this.getBundleInfo(id);
        final String expected=bundle.getVersionName()+":"+bundle.getChecksum();
        if(bundle.getStatus()!=BundleStatus.PENDING||!expected.equals(this.prefs.getString(id+"_photolayra_local",""))||
            !this.hasRecoveredEntryPoint(id)) return false;
        try {
            PhotoLayraLocalPolicy.validateTree(this.getBundleDirectory(id));
            this.requireVersionNotBelowBuiltin(bundle.getVersionName());
            return true;
        } catch(IOException error) { return false; }
    }

    synchronized boolean photoLayraPendingLocal(String id) {
        if(!this.photoLayraInstalledLocal(id)) return false;
        final BundleInfo next=this.getNextBundle();
        return next!=null&&id.equals(next.getId());
    }

    synchronized boolean photoLayraScheduleLocal(String id) {
        if(!this.photoLayraInstalledLocal(id))return false;
        final BundleInfo next=this.getNextBundle();
        // Never supersede another queued bundle; native application owns the transaction.
        if(next!=null)return id.equals(next.getId());
        return this.setNextBundleIfEmpty(id);
    }

`;
function patchUpdater(s){
 s=edit(s,'    public String publicKey = "";','    public String publicKey = "";\n    boolean photoLayraLocalOnly = false;');
 s=edit(s,'    public BundleInfo download(final String url, final String version, final String sessionKey, final String checksum) throws IOException {',
  updaterMethods+'    public BundleInfo download(final String url, final String version, final String sessionKey, final String checksum) throws IOException {\n        if(this.photoLayraLocalOnly)throw new IOException("Remote download disabled; verified local staging required");');
 s=edit(s,'        final boolean previewDownload\n    ) throws IOException {\n        this.requireSessionKeyForEncryptedUpdate(sessionKey);',
 '        final boolean previewDownload\n    ) throws IOException {\n        if(this.photoLayraLocalOnly)throw new IOException("Remote manifest disabled; verified local staging required");\n        this.requireSessionKeyForEncryptedUpdate(sessionKey);');
 s=edit(s,'            downloaded = resolvePathInsideDirectory(this.documentsDir, dest);\n\n            if (!isManifest) {','            downloaded = resolvePathInsideDirectory(this.documentsDir, dest);\n            if(this.photoLayraLocalOnly && (isManifest || setNext || this.publicKey.isEmpty())) throw new IOException("Local publication policy violation");\n\n            if (!isManifest) {');
 s=edit(s,'            bundleDir = this.getBundleDirectory(id);\n            if (!isManifest) {\n                extractedDir = this.unzip(', '            bundleDir = this.getBundleDirectory(id);\n            if (!isManifest) {\n                if(this.photoLayraLocalOnly) PhotoLayraLocalPolicy.validateArchive(downloaded);\n                extractedDir = this.unzip(');
 s=edit(s,'                this.flattenAssets(extractedDir, bundleDir);\n                movedToBundleDir = true;\n                this.cacheBundleFilesAsync(id);','                if(this.photoLayraLocalOnly) PhotoLayraLocalPolicy.validateTree(extractedDir);\n                this.flattenAssets(extractedDir, bundleDir);\n                movedToBundleDir = true;\n                if(this.photoLayraLocalOnly) PhotoLayraLocalPolicy.validateTree(bundleDir);\n                else this.cacheBundleFilesAsync(id);');
 // Capgo.Background API can be reached native-side and must not start WorkManager in local mode.
 s=edit(s,'    private boolean runDownloadGateQuiet() {\n        try {','    private boolean runDownloadGateQuiet() {\n        if(this.photoLayraLocalOnly)return false;\n        try {');
 return s;
}
const pluginMethods=String.raw`
    private boolean photoLayraLocalOnly() {
        return this.getConfig().getBoolean("photoLayraLocalOnly",false);
    }

    private boolean photoLayraRejectBridge(PluginCall call) {
        if(!photoLayraLocalOnly())return false;
        call.reject("Disabled by PhotoLayra native local OTA policy");
        return true;
    }

    // Native Java API, intentionally NOT annotated with @PluginMethod.
    public BundleInfo photoLayraInstallLocal(File staging,String sourceUrl,String version,String sessionKey,
        String checksumV4,String cipherSha,String plainSha,long bytes) throws IOException {
        if(!photoLayraLocalOnly() || this.implementation==null)throw new IOException("Local OTA unavailable");
        waitForCleanupIfNeeded();
        return this.implementation.photoLayraInstallLocal(staging,sourceUrl,version,sessionKey,checksumV4,cipherSha,plainSha,bytes);
    }
    public boolean photoLayraInstalledLocal(String bundleId) {
        return photoLayraLocalOnly() && this.implementation!=null && this.implementation.photoLayraInstalledLocal(bundleId);
    }
    public boolean photoLayraPendingLocal(String bundleId) {
        return photoLayraLocalOnly() && this.implementation!=null && this.implementation.photoLayraPendingLocal(bundleId);
    }
    public boolean photoLayraScheduleLocal(String bundleId) {
        return photoLayraLocalOnly() && this.implementation!=null && this.implementation.photoLayraScheduleLocal(bundleId);
    }

`;
function patchPlugin(s){
 s=edit(s,'    private boolean initializeUpdaterAndDestinations() {',pluginMethods+'    private boolean initializeUpdaterAndDestinations() {');
 s=edit(s,'        this.allowPreview = this.getConfig().getBoolean("allowPreview", false);','        this.implementation.photoLayraLocalOnly = photoLayraLocalOnly();\n        this.allowPreview = !photoLayraLocalOnly() && this.getConfig().getBoolean("allowPreview", false);');
 s=edit(s,'        this.persistModifyUrl = this.getConfig().getBoolean("persistModifyUrl", false);','        this.persistModifyUrl = !photoLayraLocalOnly() && this.getConfig().getBoolean("persistModifyUrl", false);');
 s=edit(s,'        this.implementation.channelUrl = trimmedOrEmpty(this.getConfig().getString("channelUrl", channelUrlDefault));','        this.implementation.channelUrl = trimmedOrEmpty(this.getConfig().getString("channelUrl", channelUrlDefault));\n        if(photoLayraLocalOnly()){this.implementation.statsUrl="";this.implementation.channelUrl="";}');
 s=edit(s,'        this.configureAutoUpdateModeFromConfig();','        if(photoLayraLocalOnly())this.updateUrl="";\n        this.configureAutoUpdateModeFromConfig();');
 s=edit(s,'        this.implementation.httpsOnly = this.getConfig().getBoolean("httpsOnly", true);','        this.implementation.httpsOnly = photoLayraLocalOnly() || this.getConfig().getBoolean("httpsOnly", true);');
 s=edit(s,'        this.implementation.builtinMinimum = builtinMinimumFromConfig(this.getConfig(), Boolean.TRUE.equals(this.allowPreview));','        this.implementation.builtinMinimum = photoLayraLocalOnly() || builtinMinimumFromConfig(this.getConfig(), Boolean.TRUE.equals(this.allowPreview));');
 s=edit(s,'    static String autoUpdateModeFromConfig(final PluginConfig pluginConfig, final Logger logger) {','    static String autoUpdateModeFromConfig(final PluginConfig pluginConfig, final Logger logger) {\n        if(pluginConfig.getBoolean("photoLayraLocalOnly",false))return AUTO_UPDATE_MODE_OFF;');
 s=edit(s,'    private boolean shouldListenForShake() {','    private boolean shouldListenForShake() {\n        if(photoLayraLocalOnly())return false;');
 s=edit(s,'        final boolean previewDownload\n    ) throws IOException {\n        if (!this.implementation.publicKey.isEmpty()','        final boolean previewDownload\n    ) throws IOException {\n        if(photoLayraLocalOnly())throw new IOException("Remote download disabled by PhotoLayra policy");\n        if (!this.implementation.publicKey.isEmpty()');
 // Only status, health handshake, reload and reset are needed at the bridge. Block mutation,
 // remote channels/preview/manifest/Play APIs and policy overrides in local-only mode.
 for(const method of ['setUpdateUrl','setStatsUrl','setChannelUrl','setCustomId','unsetChannel','setChannel','getChannel','listChannels','download','next','set','startPreviewSession','listPreviews','setPreview','resetPreview','deletePreview','checkPreviewUpdate','updatePreview','delete','setBundleError','getLatest','getMissingBundleFiles','getBundleDownloadSize','triggerUpdateCheck','setMultiDelay','cancelDelay','setShakeMenu','setShakeChannelSelector','setAppId','getAppUpdateInfo','openAppStore','performImmediateUpdate','startFlexibleUpdate','completeFlexibleUpdate']){
    const declaration='    public void '+method+'(final PluginCall call) {';
    s=edit(s,declaration,declaration+'\n        if(photoLayraRejectBridge(call))return;');
 }
 return s;
}
const results={
 'CapgoUpdater.java':patchUpdater(read('CapgoUpdater.java')),
 'CapacitorUpdaterPlugin.java':patchPlugin(read('CapacitorUpdaterPlugin.java')),
 'PhotoLayraLocalPolicy.java':policy,
};
for(const [name,source] of Object.entries(results)){
 const h=sha(source);
 if(h!==hashes[name].final)throw Error('Unexpected local patch hash '+name);
}
for(const [name,source] of Object.entries(results))fs.writeFileSync(file(name),source);
