// Product-side secretless proof generation. Only Markora manual main workflow.
// No owner private key, no release permission, no network except official QA API.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createPublicKey} from 'node:crypto';
import {assert,sha,product,hex40,assertOta} from './contract.mjs';
import {run,inspectBadging,otaEvidence,cert} from './inspect.mjs';
const env=process.env,repo='OsmanJimenez/Markora',p=product(repo);
assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===repo&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&hex40(env.GITHUB_SHA),'Markora exact main manual dispatch only');
const commit=run('git',['rev-parse','HEAD']).trim(),tree=run('git',['rev-parse','HEAD^{tree}']).trim();
assert(commit===env.GITHUB_SHA&&hex40(tree),'Unexpected product checkout');
assert(process.argv.length===4,'Usage: markora-proof.mjs qa|candidate|aosp ARG');
const [mode,arg]=process.argv.slice(2),sdk=path.join(env.ANDROID_HOME||'/invalid','build-tools','36.0.0');
const app='android/app/build/outputs/apk/debug/app-debug.apk',test='android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk';
const info=q=>{const b=fs.readFileSync(q);assert(b.length>0&&b.length<=100*1024*1024,'APK size bound');return {sha256:sha(b),bytes:b.length}};
const ota=()=>{
 assert(env.PHOTOLAYRA_OTA_FIXTURE!=='true','Production candidate cannot contain fixture');
 if(env.PHOTOLAYRA_OTA_ENABLED!=='true')return {enabled:false,channel:'disabled',protocol:null,dataSchema:null,rsaPublicSha256:null,manifestPublicSha256:null};
 const rsa=createPublicKey((env.OWNER_OTA_RSA_PUBLIC_KEY||'').replace(/\\n/g,'\n')),der=Buffer.from(env.OWNER_OTA_MANIFEST_PUBLIC_KEY||'','base64url');
 return {enabled:true,channel:'sideload',protocol:1,dataSchema:p.schema,rsaPublicSha256:sha(rsa.export({type:'pkcs1',format:'der'})),manifestPublicSha256:sha(der)};
};
const currentRun={repository:repo,commit,tree,runId:Number(env.GITHUB_RUN_ID),attempt:Number(env.GITHUB_RUN_ATTEMPT)};
assert([currentRun.runId,currentRun.attempt].every(x=>Number.isSafeInteger(x)&&x>0),'Invalid current workflow identity');
if(mode==='qa'){
 assert(/^[1-9]\d*$/.test(arg),'Explicit prior PR QA run ID required');
 const gh=route=>JSON.parse(execFileSync('gh',['api','--method','GET','repos/'+repo+'/'+route],{encoding:'utf8',maxBuffer:4*1024*1024,env:{PATH:env.PATH,HOME:env.HOME,GH_TOKEN:env.GH_TOKEN}}));
 const r=gh('actions/runs/'+arg);
 assert(r.id===Number(arg)&&r.repository.full_name===repo&&r.event==='pull_request'&&r.path==='.github/workflows/android-apk.yml'&&r.conclusion==='success'&&r.status==='completed','Wrong successful exact native PR CI');
 assert(gh('git/commits/'+r.head_sha).tree.sha===tree&&gh('git/ref/heads/main').object.sha===commit,'Prior QA source tree/main differs');
 const jobs=gh('actions/runs/'+arg+'/attempts/'+r.run_attempt+'/jobs?per_page=100').jobs;
 for(const [name,step] of [['chromium','Run real production browser QA'],['android','Boot bounded AOSP emulator and run native smoke'],['ota-fixture','Boot bounded AOSP emulator and run native smoke']]){
  assert(jobs.filter(j=>j.name===name&&j.conclusion==='success'&&j.steps?.some(s=>s.name===step&&s.conclusion==='success')).length===1,'Required QA job/step absent: '+name);
 }
 console.log('Exact main tree verified against official successful Chromium/default/OTA AOSP PR run.');
}else if(mode==='candidate'){
 assert(env.PUBLISH_APK!=='true'&&!fs.existsSync(arg),'Candidate cannot publish; use fresh output');
 const expected=ota();assertOta(expected,p);
 inspectBadging(sdk+'/aapt',app,p);inspectBadging(sdk+'/aapt',test,p,true);
 const capability=otaEvidence(app,p,expected,{rsa:env.OWNER_OTA_RSA_PUBLIC_KEY||'',ec:env.OWNER_OTA_MANIFEST_PUBLIC_KEY||''});
 const permissions=run(sdk+'/aapt',['dump','permissions',app]);
 assert(!/android.permission.(READ_MEDIA_|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE|ACCESS_FINE_LOCATION|ACCESS_COARSE_LOCATION|POST_NOTIFICATIONS|WAKE_LOCK|RECEIVE_BOOT_COMPLETED|FOREGROUND_SERVICE)|com.google.android.gms.permission.AD_ID/.test(permissions),'Unexpected broad permission');
 assert(expected.enabled===permissions.includes('android.permission.INTERNET')&&expected.enabled===permissions.includes('android.permission.ACCESS_NETWORK_STATE'),'OTA network permission mismatch');
 fs.mkdirSync(arg,{mode:0o700});fs.copyFileSync(app,arg+'/candidate.apk');fs.copyFileSync(test,arg+'/instrumentation.apk');
 fs.writeFileSync(arg+'/build-proof.json',JSON.stringify({...currentRun,fixture:false,ota:capability},null,2)+'\n',{flag:'wx'});
 console.log('Secretless candidate with native capability verified.');
}else if(mode==='aosp'){
 const meta=JSON.parse(fs.readFileSync(arg+'/signed-proof.json','utf8')),a=info(app),t=info(test);
 assert(meta.repository===repo&&meta.commit===commit&&meta.tree===tree&&meta.runId===currentRun.runId&&meta.attempt===currentRun.attempt&&meta.fixture===false&&meta.channel==='beta-owner-signed-debug'&&meta.app.sha256===a.sha256&&meta.instrumentation.sha256===t.sha256&&meta.app.bytes===a.bytes&&meta.instrumentation.bytes===t.bytes&&meta.certificateSha256===env.ANDROID_SIGNING_CERT_SHA256,'Signed AOSP candidate mismatch');
 assert(cert(sdk+'/apksigner',app)===meta.certificateSha256&&cert(sdk+'/apksigner',test)===meta.certificateSha256,'Signed AOSP cert mismatch');
 const log=fs.readFileSync('android-smoke-evidence/instrumentation.txt','utf8');
 assert(/^OK \(1 test\)/m.test(log)&&/^INSTRUMENTATION_CODE: -1$/m.test(log)&&!/FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed/.test(log),'Actual signed AOSP result absent');
 fs.writeFileSync('aosp-proof.json',JSON.stringify({...currentRun,conclusion:'success',runtime:'passed',device:'aosp',tests:1,appSha256:a.sha256,instrumentationSha256:t.sha256,certificateSha256:meta.certificateSha256},null,2)+'\n',{flag:'wx'});
}else throw Error('Unknown proof mode');
