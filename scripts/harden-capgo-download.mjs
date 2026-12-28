// Applies only the PhotoLayra OTA size policy to MPL-2.0 Capgo updater 9.1.9.
// Upstream modified files remain MPL-2.0; source at
// https://github.com/Cap-go/capacitor-updater/tree/05efe99e85c69fd44f07831b0fa6996a3c266fac
// This reproducible script is the complete local patch. Never silently patch unknown upstream code.
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
const root=path.resolve(process.env.CAPGO_PACKAGE_ROOT||'node_modules/@capgo/capacitor-updater');
const info=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
if(info.name!=='@capgo/capacitor-updater'||info.version!=='9.1.9')throw Error('Unexpected Capgo version');
const android=path.join(root,'android/src/main/java/ee/forgr/capacitor_updater');
const sha=(s)=>crypto.createHash('sha256').update(s).digest('hex');
const edit=(source,before,after)=>{
 if(source.split(before).length!==2)throw Error('Expected one exact upstream context');
 return source.replace(before,after);
};
function hardenDownload(s){
 s=edit(s,'    static final long MIN_ZIP_FREE_BYTES = 2L * 50 * 1024 * 1024;',
 '    static final long MIN_ZIP_FREE_BYTES = 2L * 50 * 1024 * 1024;\n    // PhotoLayra immutable web bundles have a 10 MiB compressed/ciphertext ceiling.\n    static final long PHOTOLAYRA_MAX_ZIP_BYTES = 10L * 1024 * 1024;');
 s=edit(s,'            boolean retriedFromZeroAfter416 = false;',
 '            if (downloadedBytes > PHOTOLAYRA_MAX_ZIP_BYTES) {\n                deleteZipTempFiles(tempFile, infoFile);\n                throw new PreRequestRefusalException("zip_size_limit");\n            }\n            boolean retriedFromZeroAfter416 = false;');
 s=edit(s,'                    if (totalLength >= 0 && downloadedBytes == totalLength && tempFile.length() == totalLength) {',
 '                    if (totalLength >= 0 && totalLength <= PHOTOLAYRA_MAX_ZIP_BYTES && downloadedBytes == totalLength && tempFile.length() == totalLength) {');
 s=edit(s,'                    // Recheck usable space now so space reclaimed by deleting a stale 416 partial is reflected.',
 '                    if (contentLength > PHOTOLAYRA_MAX_ZIP_BYTES || writePlan.writeOffset > PHOTOLAYRA_MAX_ZIP_BYTES) {\n                        throw new PreRequestRefusalException("zip_size_limit");\n                    }\n                    // Recheck usable space now so space reclaimed by deleting a stale 416 partial is reflected.');
 // Existing overload enforces the total written byte count, including resumed data, even if
 // Content-Length is absent or dishonest. Inject the explicit limit on the ZIP path only.
 s=edit(s,'                                setProgress(percent);\n                            }\n                        });\n\n                        inputStream.close();',
 '                                setProgress(percent);\n                            }\n                        }, PHOTOLAYRA_MAX_ZIP_BYTES);\n\n                        inputStream.close();');
 return s;
}
const files=[
 ['DownloadService.java','c86c0acb337482e64cd762953378f0dfa21673eef59cdb91fe25528dfda1cbb0','bf4cd2892775c80ba0007a3e968e73ceb7cd95f574f5a205813f750017531a32',hardenDownload],
 ['CapgoUpdater.java','a981533e33d0b0dd41bbbcd47838177c5e77676ee1ecb77852d9949e1b175f73','e6acb9732aec7588efde97250896fe8bdd8757621cd79ddad05be8b9fe8e4a9d',
 s=>edit(edit(s,'    static final long MAX_UNZIP_BYTES = 1024L * 1024L * 1024L;','    static final long MAX_UNZIP_BYTES = 64L * 1024L * 1024L;'),
   '    static final int MAX_UNZIP_ENTRIES = 50_000;','    static final int MAX_UNZIP_ENTRIES = 512;')]
];
// Compute and verify all modifications before writing either file; fail on drift, never
// partially apply unknown code. Reapplying requires exact output hashes (filled below).
const result=files.map(([file,original,patchedExpected,patch])=>{
 const filename=path.join(android,file), data=fs.readFileSync(filename,'utf8'), hash=sha(data);
 if(hash===patchedExpected)return {filename,patched:data,hash,already:true};
 if(hash!==original)throw Error('Capgo source checksum changed: '+file+' '+hash);
 const patched=patch(data);
 if(sha(patched)!==patchedExpected)throw Error('Unexpected patch output: '+file);
 return {filename,patched,hash:patchedExpected,already:false};
});
for(const {filename,patched,hash,already} of result){if(!already)fs.writeFileSync(filename,patched);console.log(path.basename(filename),hash,already?"already patched":"patched");}
