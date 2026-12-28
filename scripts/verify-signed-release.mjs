// Validate only the signing metadata produced by the protected signing job, against
// the exact APK bytes downloaded from that job and expected repository fingerprint.
// Cryptographic APK signature validation itself happens in the signing job before AOSP.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {expectedOtaEvidence,inspectOtaApk} from './ota-apk-evidence.mjs';
export function assertOwnerSignedArtifact(meta, bytes, {version, versionCode, commit, fingerprint, ota=expectedOtaEvidence({})}) {
 const norm=typeof fingerprint==='string'?fingerprint.replace(/:/g,'').toLowerCase():'';
 const keys=['applicationId','version','versionCode','channel','commit','certificateSha256','bytes','apkSha256','webLiveUpdate'].sort();
 if(!meta||typeof meta!=='object'||Array.isArray(meta)||Object.keys(meta).sort().join(';')!==keys.join(';'))throw Error('Owner signing evidence missing or malformed');
 if(!/^[a-f0-9]{64}$/.test(norm)||meta.certificateSha256!==norm)throw Error('APK owner certificate fingerprint mismatch');
 if(!/^[a-f0-9]{40}$/.test(commit)||meta.commit!==commit)throw Error('Signing evidence is not for exact current commit');
 if(!/^\d+\.\d+\.\d+$/.test(version)||meta.version!==version||!Number.isSafeInteger(versionCode)||versionCode<5||meta.versionCode!==versionCode)throw Error('Signing evidence native version mismatch');
 if(meta.applicationId!=='dev.osmanjimenez.lumaplexa'||meta.channel!=='beta-owner-signed-debug')throw Error('Owner signing evidence channel or package mismatch');
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>100*1024*1024||meta.bytes!==bytes.length||!(/^[a-f0-9]{64}$/.test(meta.apkSha256))||meta.apkSha256!==crypto.createHash('sha256').update(bytes).digest('hex'))throw Error('Signed APK hash or length mismatch');
 if(!meta.webLiveUpdate||Object.keys(meta.webLiveUpdate).sort().join(';')!==Object.keys(ota).sort().join(';')||Object.keys(ota).some(k=>meta.webLiveUpdate[k]!==ota[k]))throw Error('APK OTA capability/anchor evidence mismatch');
 return Object.freeze({...meta});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;
 const versionCode=Number(fs.readFileSync('android/app/build.gradle','utf8').match(/^\s*versionCode\s+(\d+)/m)?.[1]);
 const meta=JSON.parse(fs.readFileSync('release-input/apk/photolayra-owner-signing.json','utf8'));
 const path='release-input/apk/app-debug.apk';
 const ota=inspectOtaApk(path);
 const checked=assertOwnerSignedArtifact(meta,fs.readFileSync(path),{version,versionCode,commit:process.env.GITHUB_SHA,fingerprint:process.env.ANDROID_SIGNING_CERT_SHA256,ota});
 console.log('Owner-signed release metadata verified',checked.version,checked.versionCode,checked.certificateSha256,checked.apkSha256);
}
