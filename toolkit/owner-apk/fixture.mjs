// PR-only ephemeral signer. Never invokes the production entrypoint, and
// never reads owner credential inputs. The only private key is generated here.
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createPublicKey} from 'node:crypto';
import {assert,assertPublishEvidence,product,sha,hex40,assertFixtureEnv} from './contract.mjs';
import {run,cert} from './inspect.mjs';
import {signPair} from './core.mjs';
import {assertOwnerSignedArtifact} from '../../scripts/verify-signed-release.mjs';
const env=process.env;assertFixtureEnv(env);
const p=product(env.GITHUB_REPOSITORY),commit=run('git',['rev-parse','HEAD']).trim();assert(hex40(commit),'Invalid exact checkout');
const app='android/app/build/outputs/apk/debug/app-debug.apk',test='android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk';
const sdk=path.join(env.ANDROID_HOME||'/invalid','build-tools','36.0.0');
const fixtureOta=env.PHOTOLAYRA_OTA_FIXTURE==='true';
assert((env.PHOTOLAYRA_OTA_ENABLED==='true')===fixtureOta,'Only default or ephemeral OTA fixture variant');
const rsa=env.PHOTOLAYRA_OTA_RSA_PUBLIC_KEY||'',ec=env.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY||'';
const ota=fixtureOta?{enabled:true,channel:'sideload',protocol:1,dataSchema:p.schema,rsaPublicSha256:sha(createPublicKey(rsa.replace(/\\n/g,'\n')).export({type:'pkcs1',format:'der'})),manifestPublicSha256:sha(Buffer.from(ec,'base64url'))}:{enabled:false,channel:'disabled',protocol:null,dataSchema:null,rsaPublicSha256:null,manifestPublicSha256:null};
const temp=fs.mkdtempSync(path.join(env.RUNNER_TEMP,'isolated-apk-fixture-'));
try{
 const key=path.join(temp,'fixture.jks'),password=randomBytes(18).toString('hex'),alias='isolated-fixture';
 run('keytool',['-genkeypair','-keystore',key,'-alias',alias,'-keyalg','RSA','-keysize','2048','-validity','1','-dname','CN=PhotoLayra isolated disposable QA','-storepass:env','KS_PASS','-keypass:env','KS_PASS','-noprompt'],{KS_PASS:password});
 const der=path.join(temp,'certificate.der');
 run('keytool',['-exportcert','-keystore',key,'-alias',alias,'-storepass:env','KS_PASS','-file',der],{KS_PASS:password});
 const certificate=sha(fs.readFileSync(der));
 assert(cert(path.join(sdk,'apksigner'),app)!==certificate,'Fixture must exercise actual certificate change');
 const signed=path.join(temp,'signed');
 const evidence=signPair({app,test,output:signed,product:p,ota,anchors:{rsa,ec},certificate,keystore:key,password,keyPassword:password,alias,sdk,fixture:true});
 const meta={...evidence,repository:env.GITHUB_REPOSITORY,commit,applicationId:p.id,version:p.version,versionCode:p.code,runId:Number(env.GITHUB_RUN_ID),attempt:Number(env.GITHUB_RUN_ATTEMPT)};
 assert(meta.fixture&&meta.channel==='qa-fixture-not-publishable','Fixture evidence must be nonpublishable');
 // Otherwise valid matching AOSP proof and actual signer still cannot promote it.
 const qa={repository:meta.repository,commit,runId:meta.runId,attempt:meta.attempt,conclusion:'success',runtime:'passed',device:'aosp',tests:2,appSha256:meta.app.sha256,instrumentationSha256:meta.instrumentation.sha256,certificateSha256:certificate};
 const actual={...meta.app,certificateSha256:certificate,signers:1};
 // Require explicit rejection diagnostics, never relabel fixture metadata.
 let rejected=false;try{assertPublishEvidence(meta,qa,meta.repository,commit,actual)}catch(e){rejected=e.message==='Invalid signed APK release metadata'}assert(rejected,'Publication gate accepted or rejected fixture for wrong reason');
 const legacyMeta={applicationId:p.id,version:p.version,versionCode:p.code,channel:meta.channel,commit,certificateSha256:certificate,bytes:meta.app.bytes,apkSha256:meta.app.sha256,webLiveUpdate:meta.webLiveUpdate};
 const actualBytes=fs.readFileSync(path.join(signed,'app.apk')),expected={version:p.version,versionCode:p.code,commit,fingerprint:certificate,ota:meta.webLiveUpdate};
 let legacyRejected=false;try{assertOwnerSignedArtifact(legacyMeta,actualBytes,expected)}catch(e){legacyRejected=e.message==='Owner signing evidence channel or package mismatch'}assert(legacyRejected,'Existing publish-beta verifier accepted or rejected fixture for wrong reason');
 // Replace both only after exact payload, signer and publication rejection verification.
 fs.copyFileSync(path.join(signed,'app.apk'),app);fs.copyFileSync(path.join(signed,'instrumentation.apk'),test);
 fs.writeFileSync(path.join(env.RUNNER_TEMP,'isolated-owner-apk-fixture-proof.json'),JSON.stringify(meta,null,2)+'\n',{mode:0o600,flag:'wx'});
 console.log('Isolated fixture re-signed actual APK+test, payload identity and certificate verified; release proof rejected. AOSP must run next on these exact bytes.');
}finally{fs.rmSync(temp,{recursive:true,force:true})}
