// Isolated signer core. Production and fixture entrypoints have separate
// guards. No network or checkout/deps. Only APKs and reviewed tool binaries.
import fs from 'node:fs';
import path from 'node:path';
import {assert,assertOta,sha,hex64,assertFixtureEnv} from './contract.mjs';
import {run,zipEvidence,otaEvidence,inspectBadging,cert} from './inspect.mjs';
export function signPair({app,test,output,product,ota,anchors,certificate,keystore,password,keyPassword,alias,sdk,fixture=false}){
 if(fixture)assertFixtureEnv(process.env);
 assert(hex64(certificate)&&!fs.existsSync(output)&&typeof alias==='string'&&alias.length>0,'Invalid signing parameters');
 assertOta(ota,product);
 const signer=path.join(sdk,'apksigner'),aapt=path.join(sdk,'aapt');
 inspectBadging(aapt,app,product);inspectBadging(aapt,test,product,true);
 otaEvidence(app,product,ota,anchors,fixture);
 const originalApp=zipEvidence(app,'payload','',fixture),originalTest=zipEvidence(test,'payload','',fixture);
 fs.mkdirSync(output,{mode:0o700});
 try{
  const signedApp=path.join(output,'app.apk'),signedTest=path.join(output,'instrumentation.apk');
  const sign=(src,dst)=>run(signer,['sign','--ks',keystore,'--ks-key-alias',alias,'--ks-pass','env:KS_PASS','--key-pass','env:KEY_PASS','--in',src,'--out',dst],{KS_PASS:password,KEY_PASS:keyPassword});
  sign(app,signedApp);sign(test,signedTest);
  assert(cert(signer,signedApp)===certificate&&cert(signer,signedTest)===certificate,'Actual signed certificate differs from expected');
  assert(zipEvidence(signedApp,'payload','',fixture)===originalApp&&zipEvidence(signedTest,'payload','',fixture)===originalTest,'APK payload changed during signing');
  inspectBadging(aapt,signedApp,product);inspectBadging(aapt,signedTest,product,true);
  const webLiveUpdate=otaEvidence(signedApp,product,ota,anchors,fixture);
  const record=q=>{const bytes=fs.readFileSync(q);return {sha256:sha(bytes),bytes:bytes.length}};
  return {fixture,channel:fixture?'qa-fixture-not-publishable':'beta-owner-signed-debug',certificateSha256:certificate,webLiveUpdate,app:record(signedApp),instrumentation:record(signedTest)};
 }catch(e){fs.rmSync(output,{recursive:true,force:true});throw e}
}
