// Immutable native OTA capability evidence from the actual signed APK.
// This is not the update status; publication of a signed manifest is separate.
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export function expectedOtaEvidence(env=process.env){
 if(env.PHOTOLAYRA_OTA_ENABLED!=='true')return Object.freeze({enabled:false,channel:'disabled',protocol:null,dataSchema:null,rsaPublicSha256:null,manifestPublicSha256:null});
 if(env.PHOTOLAYRA_OTA_CHANNEL!=='sideload')throw Error('OTA capability is sideload only');
 const pem=(env.PHOTOLAYRA_OTA_RSA_PUBLIC_KEY??'').replace(/\\n/g,'\n').trim(),ecString=env.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY??'';
 const rsa=crypto.createPublicKey(pem),der=Buffer.from(ecString,'base64url'),ec=crypto.createPublicKey({key:der,type:'spki',format:'der'});
 if(rsa.asymmetricKeyType!=='rsa'||rsa.asymmetricKeyDetails?.modulusLength!==2048||ec.asymmetricKeyType!=='ec'||ec.asymmetricKeyDetails?.namedCurve!=='prime256v1'||der.toString('base64url')!==ecString)throw Error('Invalid immutable OTA anchors');
 return Object.freeze({enabled:true,channel:'sideload',protocol:1,dataSchema:2,rsaPublicSha256:digest(rsa.export({type:'pkcs1',format:'der'})),manifestPublicSha256:digest(der)});
}
export function inspectOtaApk(apkPath,env=process.env){
 const expected=expectedOtaEvidence(env);
 const readJson=name=>JSON.parse(execFileSync('unzip',['-p',apkPath,'assets/'+name],{encoding:'utf8',maxBuffer:2*1024*1024,env:{PATH:process.env.PATH}}));
 const config=readJson('capacitor.config.json'),plugins=readJson('capacitor.plugins.json');
 if(!Array.isArray(plugins))throw Error('Invalid Capacitor native plugin registry');
 const installed=plugins.some(p=>p.pkg==='@capgo/capacitor-updater');
 const u=config.plugins?.CapacitorUpdater;
 if(!expected.enabled){if(installed||u!=null)throw Error('Disabled APK unexpectedly has native updater');return expected;}
 if(!installed||!u||u.photoLayraLocalOnly!==true||u.autoUpdate!=='off'||u.updateUrl!==''||u.channelUrl!==''||u.statsUrl!==''||u.httpsOnly!==true||u.allowModifyUrl!==false||u.allowModifyAppId!==false||u.allowPreview!==false)throw Error('APK native OTA policy mismatch');
 const nativeRsa=crypto.createPublicKey(u.publicKey);
 if(digest(nativeRsa.export({type:'pkcs1',format:'der'}))!==expected.rsaPublicSha256)throw Error('APK RSA trust anchor mismatch');
 // Immutable EC public anchor is compiled into the native plugin's DEX rather than supplied to JS.
 execFileSync('python3',['-c',
  'import sys,zipfile\nwith zipfile.ZipFile(sys.argv[1]) as z:\n if not any(sys.argv[2].encode() in z.read(n) for n in z.namelist() if n.startswith("classes") and n.endswith(".dex")): raise SystemExit("Native EC trust anchor absent")',
  apkPath,env.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY],{stdio:'pipe',env:{PATH:process.env.PATH}});
 return expected;
}
