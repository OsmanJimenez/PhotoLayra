// INACTIVE until product workflow is audited, actual owner provisioning and
// signed AOSP pass. No private signing keys on this runner. Draft first,
// exact remote digest + main, then publish; never replace existing assets.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {assert,assertDispatch,assertPublishEvidence,sha} from './contract.mjs';
import {cert,inspectBadging,otaEvidence} from './inspect.mjs';
const env=process.env,p=assertDispatch(env);
assert(env.GITHUB_REPOSITORY==='OsmanJimenez/Markora'&&env.OWNER_PUBLIC_RELEASE_ACK==='true'&&!env.ANDROID_KEYSTORE_BASE64&&!env.ANDROID_KEYSTORE_PASSWORD&&!env.ANDROID_KEY_PASSWORD,'Explicit owner public release acknowledgement and key-free runner required');
assert(process.argv.length===5,'Usage: publish-prepared.mjs release-dir signed-proof.json trusted-aosp-proof.json');
const dir=path.resolve(process.argv[2]),tag='v'+p.version+'-beta.'+env.GITHUB_SHA.slice(0,12),name=p.name+'-'+p.version+'-debug.apk';
const names=[name,name+'.sha256','apk-manifest.json'];
assert(fs.readdirSync(dir).sort().join()===names.slice().sort().join(),'Unexpected release assets');
const manifest=JSON.parse(fs.readFileSync(path.join(dir,'apk-manifest.json'),'utf8')),apk=fs.readFileSync(path.join(dir,name));
assert(manifest.commit===env.GITHUB_SHA&&manifest.tag===tag&&manifest.applicationId===p.id&&manifest.versionCode===p.code&&manifest.version===p.version&&manifest.certificateSha256===env.ANDROID_SIGNING_CERT_SHA256&&manifest.apk.file===name&&manifest.apk.sha256===sha(apk)&&manifest.apk.bytes===apk.length&&manifest.apk.url==='https://github.com/'+env.GITHUB_REPOSITORY+'/releases/download/'+tag+'/'+name,'Prepared release mismatched');
assert(fs.readFileSync(path.join(dir,name+'.sha256'),'utf8')===sha(apk)+'  '+name+'\n','Prepared checksum mismatch');
const meta=JSON.parse(fs.readFileSync(process.argv[3],'utf8')),qa=JSON.parse(fs.readFileSync(process.argv[4],'utf8')),sdk=env.ANDROID_HOME+'/build-tools/36.0.0',apkFile=path.join(dir,name);
assert(meta.runId===Number(env.GITHUB_RUN_ID)&&meta.attempt===Number(env.GITHUB_RUN_ATTEMPT),'Signed evidence run differs');
assertPublishEvidence(meta,qa,env.GITHUB_REPOSITORY,env.GITHUB_SHA,{sha256:sha(apk),bytes:apk.length,certificateSha256:cert(sdk+'/apksigner',apkFile),signers:1});
inspectBadging(sdk+'/aapt',apkFile,p);otaEvidence(apkFile,p,meta.webLiveUpdate,{rsa:env.OWNER_OTA_RSA_PUBLIC_KEY||'',ec:env.OWNER_OTA_MANIFEST_PUBLIC_KEY||''});
const child=(cmd,args,withToken=false)=>execFileSync(cmd,args,{encoding:'utf8',maxBuffer:4*1024*1024,env:{PATH:env.PATH,HOME:env.HOME,...(withToken?{GH_TOKEN:env.GH_TOKEN}:{})},stdio:['ignore','pipe','pipe']});
const gh=(...a)=>child('gh',a,true);
const api=route=>JSON.parse(gh('api','--method','GET','repos/'+env.GITHUB_REPOSITORY+'/'+route));
const exactMain=()=>assert(api('git/ref/heads/main').object.sha===env.GITHUB_SHA,'Main moved');
const absence=route=>{try{api(route);throw Error('Existing tag/release: refusing overwrite')}catch(e){if(!String(e.stderr||'').includes('HTTP 404'))throw e}};
const live=path.join(env.RUNNER_TEMP||os.tmpdir(),'owner-release-'+tag);assert(!fs.existsSync(live),'Fresh verification directory required');
exactMain();absence('git/ref/tags/'+tag);absence('releases/tags/'+tag);
gh('release','create',tag,'--repo',env.GITHUB_REPOSITORY,'--target',env.GITHUB_SHA,'--draft','--prerelease','--title',p.name+' owner-signed beta '+p.version,'--notes','Owner-managed persistent signing; back up local data before migrating from a different legacy certificate. No automatic uninstallation.',...names.map(n=>path.join(dir,n)));
try{
 const draft=JSON.parse(gh('release','view',tag,'--repo',env.GITHUB_REPOSITORY,'--json','isDraft,tagName,targetCommitish,assets'));
 assert(draft.isDraft&&draft.tagName===tag&&draft.targetCommitish===env.GITHUB_SHA&&draft.assets.map(a=>a.name).sort().join()===names.slice().sort().join(),'Unexpected draft');
 fs.mkdirSync(live,{mode:0o700});
 gh('release','download',tag,'--repo',env.GITHUB_REPOSITORY,'--dir',live);
 for(const n of names)assert(fs.readFileSync(path.join(live,n)).equals(fs.readFileSync(path.join(dir,n))),'Draft download mismatch');
 exactMain();gh('release','edit',tag,'--repo',env.GITHUB_REPOSITORY,'--draft=false','--latest=false');
 const rel=api('releases/tags/'+tag);assert(!rel.draft&&rel.prerelease&&api('git/ref/tags/'+tag).object.sha===env.GITHUB_SHA,'Published tag/metadata differs');
 for(const n of names){
  const asset=rel.assets.find(a=>a.name===n);assert(asset?.browser_download_url==='https://github.com/'+env.GITHUB_REPOSITORY+'/releases/download/'+tag+'/'+n,'Unexpected asset URL');
  child('curl',['--fail','--location','--proto','=https','--proto-redir','=https','--max-redirs','3','--max-filesize','104857600','--max-time','120','--silent','--show-error','--output',path.join(live,n),asset.browser_download_url]);
  assert(fs.readFileSync(path.join(live,n)).equals(fs.readFileSync(path.join(dir,n))),'Public HTTPS asset mismatch; do not advertise release');
 }
 console.log('Exact owner-signed beta verified on public HTTPS: '+manifest.apk.url);
}finally{fs.rmSync(live,{recursive:true,force:true})}
