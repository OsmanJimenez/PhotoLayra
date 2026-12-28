import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createHash,createPrivateKey,createPublicKey,verify,publicDecrypt,constants} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {zipWeb,readWeb,bundleFixture} from './prepare-ota-fixtures.mjs';
const REPO='OsmanJimenez/PhotoLayra', APP='dev.osmanjimenez.lumaplexa', PTR='refs/heads/ota-manifest/sideload', PUBLIC='https://osmanjimenez.github.io/PhotoLayra/updates/manifest.json';
const sha=b=>createHash('sha256').update(b).digest('hex');
const hex40=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const hex64=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const newer=(a,b)=>{const A=a.split('.').map(Number),B=b.split('.').map(Number);for(let i=0;i<3;i++){if(A[i]!==B[i])return A[i]>B[i]}return false};
const semver=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(x);
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
function child(cmd,args){const env={...process.env}; delete env.PHOTOLAYRA_OTA_RSA_PRIVATE_KEY;delete env.PHOTOLAYRA_OTA_MANIFEST_PRIVATE_KEY;return execFileSync(cmd,args,{env,encoding:'utf8',maxBuffer:4*1024*1024,stdio:['ignore','pipe','pipe']}).trim()}
const git=(...a)=>child('git',a);
const gh=(...a)=>child('gh',a);
const api=(p)=>JSON.parse(gh('api','repos/'+REPO+'/'+p));
const pub=(tag,file)=>'https://github.com/'+REPO+'/releases/download/'+tag+'/'+file;
function publicKeys(env=process.env){
 const rsa=createPublicKey((env.PHOTOLAYRA_OTA_RSA_PUBLIC_KEY??'').replace(/\\n/g,'\n'));
 const encoded=env.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY??'',der=Buffer.from(encoded,'base64url');
 assert(der.toString('base64url')===encoded,'Invalid EC public anchor');
 const ec=createPublicKey({key:der,type:'spki',format:'der'});
 assert(rsa.asymmetricKeyType==='rsa'&&rsa.asymmetricKeyDetails.modulusLength===2048&&ec.asymmetricKeyType==='ec'&&ec.asymmetricKeyDetails.namedCurve==='prime256v1','Invalid public anchors');
 return {rsa,ec,rsaHash:sha(rsa.export({type:'pkcs1',format:'der'})),ecHash:sha(ec.export({type:'spki',format:'der'}))};
}
function ownerKeys(p,env=process.env){
 const rsa=createPrivateKey((env.PHOTOLAYRA_OTA_RSA_PRIVATE_KEY??'').replace(/\\n/g,'\n'));
 const ec=createPrivateKey((env.PHOTOLAYRA_OTA_MANIFEST_PRIVATE_KEY??'').replace(/\\n/g,'\n'));
 assert(sha(createPublicKey(rsa).export({type:'pkcs1',format:'der'}))===p.rsaHash&&sha(createPublicKey(ec).export({type:'spki',format:'der'}))===p.ecHash,'Private/public anchor mismatch');
 return {rsa:{privateKey:rsa,publicKey:p.rsa},ec:{privateKey:ec,publicKey:p.ec}};
}
function parseManifest(bytes,p,{allowExpired=false}={}){
 assert(bytes.length>0&&bytes.length<=32768,'Envelope bound');
 const o=JSON.parse(bytes.toString('utf8'));
 assert(Object.keys(o).sort().join() === 'payload,signature','Invalid envelope');
 const decode=(x)=>{assert(typeof x==='string'&&/^[A-Za-z0-9_-]+$/.test(x),'Invalid base64url');const b=Buffer.from(x,'base64url');assert(b.toString('base64url')===x,'Noncanonical base64url');return b};
 const payload=decode(o.payload),signature=decode(o.signature);
 assert(payload.length<=8192&&signature.length<=72&&verify('sha256',payload,p.ec,signature),'Signature invalid');
 const m=JSON.parse(payload.toString('utf8'));
 const keys=['protocol','applicationId','channel','dataSchema','revision','version','commit','nativeMin','nativeMax','issuedAt','expiresAt','bytes','sha256','plainSha256','checksumV4','sessionKey','url'];
 assert(Object.keys(m).sort().join()===keys.sort().join()&&JSON.stringify(m)===payload.toString('utf8'),'Noncanonical payload');
 const now=Math.floor(Date.now()/1000);
 assert(m.protocol===1&&m.applicationId===APP&&m.channel==='sideload'&&m.dataSchema===2&&m.nativeMin===5&&m.nativeMax===5,'Incompatible protocol/native');
 assert(Number.isSafeInteger(m.revision)&&m.revision>0&&semver(m.version)&&hex40(m.commit),'Invalid revision/version');
 assert(Number.isSafeInteger(m.issuedAt)&&Number.isSafeInteger(m.expiresAt)&&m.issuedAt<=now+300&&m.expiresAt>m.issuedAt&&m.expiresAt-m.issuedAt<=2592000&&(allowExpired||m.expiresAt>now),'Invalid manifest validity');
 assert(Number.isSafeInteger(m.bytes)&&m.bytes>0&&m.bytes<=10485760&&m.bytes%16===0&&hex64(m.sha256)&&hex64(m.plainSha256),'Invalid encrypted metadata');
 assert(/^[0-9a-f]{512}$/.test(m.checksumV4)&&/^[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]{342}==$/.test(m.sessionKey),'Invalid Capgo V4');
 const dig=publicDecrypt({key:p.rsa,padding:constants.RSA_PKCS1_PADDING},Buffer.from(m.checksumV4,'hex'));
 assert(dig.toString('hex')===m.plainSha256+m.sha256,'RSA V4 checksum mismatch');
 assert(m.url===pub('ota-v'+m.version+'-r'+m.revision+'-'+m.commit.slice(0,12),'PhotoLayra-ota-'+m.version+'-r'+m.revision+'.zip.enc'),'Invalid immutable URL');
 return m;
}
function get(url,file,max){
 assert(url.startsWith('https://github.com/'+REPO+'/releases/download/')||url===PUBLIC,'Unexpected URL');
 const resolved=child('curl',['-fLsS','--proto','=https','--proto-redir','=https','--max-redirs','3','--max-filesize',String(max),'--max-time','120','--retry','2','--output',file,'--write-out','%{url_effective}',url]);
 const host=new URL(resolved).hostname;
 assert(['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','osmanjimenez.github.io'].includes(host),'Unexpected CDN');
 assert(fs.statSync(file).size<=max,'Download bound');return fs.readFileSync(file);
}
const main=()=>api('git/ref/heads/main').object.sha;
const currentPointer=()=>{const s=git('ls-remote','origin',PTR);if(!s)return '';const r=s.split(/\s+/);assert(r.length===2&&hex40(r[0])&&r[1]===PTR,'Invalid pointer ref');return r[0]};
function pointer(p,temp,{allowExpired=false}={}){
 const old=currentPointer();if(!old)return {old,m:null};
 git('fetch','--no-tags','origin',PTR);
 assert(git('rev-parse','FETCH_HEAD')===old,'Pointer changed');
 const b=Buffer.from(git('show',old+':manifest.json'));
 const m=parseManifest(b,p,{allowExpired});
 const manifest= get(pub('ota-v'+m.version+'-r'+m.revision+'-'+m.commit.slice(0,12),'manifest.json'),path.join(temp,'old-envelope'),32768);
 assert(b.equals(manifest),'Pointer differs from immutable release manifest');
 const bundle=get(m.url,path.join(temp,'old-bundle'),10485760);
 assert(bundle.length===m.bytes&&sha(bundle)===m.sha256,'Pointer bundle mismatch');
 return {old,m,b};
}
function assertQA(runId,commit){
 assert(/^[1-9]\d*$/.test(runId),'Need exact AOSP CI run ID');
 const run=api('actions/runs/'+runId);
 assert(run.path==='.github/workflows/ci.yml'&&run.event==='pull_request'&&run.conclusion==='success'&&hex40(run.head_sha),'AOSP evidence invalid');
 const tree=api('git/commits/'+run.head_sha).tree.sha;
 assert(tree===api('git/commits/'+commit).tree.sha,'AOSP evidence differs from exact main tree');
 const jobs=api('actions/runs/'+runId+'/jobs?filter=latest&per_page=100').jobs;
 for(const name of ['web','android','ota-fixture'])assert(jobs.filter(j=>j.name===name&&j.conclusion==='success').length===1,'Missing successful '+name+' QA');
}
function assertAPK(meta,p,tag,cert){
 assert(meta.applicationId===APP&&meta.channel==='beta-debug'&&meta.tag===tag&&meta.name==='PhotoLayra'&&meta.versionCode===5&&semver(meta.version)&&hex40(meta.commit)&&tag==='v'+meta.version+'-beta.'+meta.commit.slice(0,12),'Native release metadata incompatible');
 assert(hex64(cert)&&meta.certificateSha256===cert&&meta.signedWith?.startsWith('owner-managed persistent Android beta certificate'),'Owner certificate metadata mismatch');
 const a=meta.webLiveUpdate;
 assert(a?.enabled===true&&a.channel==='sideload'&&a.protocol===1&&a.dataSchema===2&&a.rsaPublicSha256===p.rsaHash&&a.manifestPublicSha256===p.ecHash,'Installed APK trust anchors mismatch');
 assert(meta.apk?.file==='PhotoLayra-'+meta.version+'-debug.apk'&&meta.apk.url===pub(tag,meta.apk.file)&&hex64(meta.apk.sha256)&&Number.isSafeInteger(meta.apk.bytes)&&meta.apk.bytes>0&&meta.apk.bytes<=100*1024*1024,'Invalid APK asset');
}
function compareNative(base,commit){
 git('merge-base','--is-ancestor',base,commit);
 const changed=git('diff','--name-only',base,commit).split('\n').filter(Boolean);
 // Conservative allowlist: never change native, dependencies, core DB/OTA, build or activation mechanics.
 assert(changed.every(x=>/^src\/app\/features\/[A-Za-z0-9_.\/-]+$/.test(x)||x==='src/styles.css'||/^public\/(?!updates\/)[A-Za-z0-9_.\/-]+$/.test(x)||/^docs\/[A-Za-z0-9_.\/-]+$/.test(x)||/^tests\/[A-Za-z0-9_.\/-]+$/.test(x)),'Native/schema/core/build or other nonapproved changes since owner APK; publish a new APK instead');
}
function publish(temp){
 assert(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_EVENT_NAME==='workflow_dispatch'&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.GITHUB_REPOSITORY===REPO&&process.env.PUBLISH_OTA==='true'&&process.env.PHOTOLAYRA_OWNER_OTA_ENABLED==='true','OTA production publication disabled');
 const commit=process.env.GITHUB_SHA,version=process.env.OTA_VERSION,revision=Number(process.env.OTA_REVISION),nativeTag=process.env.OTA_NATIVE_TAG;
 assert(hex40(commit)&&git('rev-parse','HEAD')===commit&&main()===commit,'Main changed');
 assert(semver(version)&&Number.isSafeInteger(revision)&&revision>0&&String(revision)===process.env.OTA_REVISION&&/^v\d+\.\d+\.\d+-beta\.[a-f0-9]{12}$/.test(nativeTag),'Invalid OTA inputs');
 const p=publicKeys(), keys=ownerKeys(p);
 assertQA(process.env.OTA_QA_RUN,commit);
 const old=pointer(p,temp,{allowExpired:true});
 assert(revision>(old.m?.revision??0)&&(!old.m||newer(version,old.m.version)),'Revision and semantic version must increase');
 const meta=JSON.parse(get(pub(nativeTag,'apk-manifest.json'),path.join(temp,'native.json'),65536));
 const cert=(process.env.ANDROID_SIGNING_CERT_SHA256??'').replace(/:/g,'').toLowerCase();
 assertAPK(meta,p,nativeTag,cert);
 assert(newer(version,meta.version),'OTA version must exceed native APK version');
 const rel=gh('release','view',nativeTag,'--repo',REPO,'--json','isDraft,tagName');
 assert(!JSON.parse(rel).isDraft&&JSON.parse(rel).tagName===nativeTag,'Owner release absent');
 assert(api('git/ref/tags/'+nativeTag).object.sha===meta.commit,'Native release tag differs from recorded commit');
 const apkFile=path.join(temp,'owner.apk'),apk=get(meta.apk.url,apkFile,100*1024*1024);
 assert(apk.length===meta.apk.bytes&&sha(apk)===meta.apk.sha256,'Owner APK byte mismatch');
 const signer=child(path.join(process.env.ANDROID_HOME,'build-tools/36.0.0/apksigner'),['verify','--print-certs',apkFile]);
 const certs=[...signer.matchAll(/Signer #\d+ certificate SHA-256 digest:\s*([a-fA-F0-9]{64})/g)].map(m=>m[1].toLowerCase());assert(certs.length===1&&certs[0]===cert,'Actual APK certificate mismatch');
 const badging=child(path.join(process.env.ANDROID_HOME,'build-tools/36.0.0/aapt'),['dump','badging',apkFile]);assert(badging.includes("package: name='"+APP+"' versionCode='5'"),'Actual native APK size/code mismatch');
 const cfg=JSON.parse(child('unzip',['-p',apkFile,'assets/capacitor.config.json']));
 const updater=cfg.plugins?.CapacitorUpdater;
 assert(updater?.photoLayraLocalOnly===true&&updater.autoUpdate==='off'&&sha(createPublicKey(updater.publicKey).export({type:'pkcs1',format:'der'}))===p.rsaHash,'Actual APK RSA anchor/config mismatch');
 const ecAnchor=(process.env.PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY??'');
 const dexNames=child('unzip',['-Z1',apkFile]).split('\n').filter(x=>/^classes(?:[2-9][0-9]*)?\.dex$/.test(x));
 assert(dexNames.length>0&&dexNames.some(name=>execFileSync('unzip',['-p',apkFile,name],{maxBuffer:100*1024*1024,env:{PATH:process.env.PATH}}).includes(Buffer.from(ecAnchor))),'Actual APK EC anchor missing from DEX');
 compareNative(meta.commit,commit);
 const zip=zipWeb(readWeb('dist/lumaplexa/browser',{fixture:false}));
 const generated=bundleFixture(zip,version,revision,commit,keys.rsa,keys.ec,Math.floor(Date.now()/1000),29*86400);
 const envelope=Buffer.from(generated.envelope),m=parseManifest(envelope,p),tag='ota-v'+version+'-r'+revision+'-'+commit.slice(0,12),asset='PhotoLayra-ota-'+version+'-r'+revision+'.zip.enc';
 assert(sha(generated.bytes)===m.sha256,'Generated bytes mismatch');
 const out=path.join(temp,'out');fs.mkdirSync(out);
 fs.writeFileSync(path.join(out,asset),generated.bytes);fs.writeFileSync(path.join(out,'manifest.json'),envelope);
 assert(main()===commit&&currentPointer()===old.old,'Main/pointer changed before release');
 // No clobber: existing tag/release causes GH release create to fail; verify absence first.
 assert(!git('ls-remote','origin','refs/tags/'+tag),'Immutable tag already exists');
 gh('release','create',tag,'--repo',REPO,'--target',commit,'--prerelease','--latest=false','--title','PhotoLayra signed OTA r'+revision,'--notes','Owner-signed sideload web bundle; no APK or native update.',path.join(out,asset),path.join(out,'manifest.json'));
 assert(api('git/ref/tags/'+tag).object.sha===commit,'Released tag differs from exact main commit');
 const downloaded=get(m.url,path.join(temp,'verified.zip.enc'),10485760),pubManifest=get(pub(tag,'manifest.json'),path.join(temp,'verified.json'),32768);
 assert(downloaded.equals(generated.bytes)&&pubManifest.equals(envelope),'Public release not exact');
 assert(main()===commit&&currentPointer()===old.old,'Main/pointer changed before publication');
 // Git plumbing creates exactly one-file tree on dedicated pointer branch, no working-tree or main writes.
 const blob=git('hash-object','-w',path.join(out,'manifest.json'));
 const tree=execFileSync('git',['mktree'],{input:'100644 blob '+blob+'\tmanifest.json\n',encoding:'utf8'}).trim();
 const args=['-c','user.name=PhotoLayra OTA','-c','user.email=actions@users.noreply.github.com','commit-tree',tree,'-m','Publish verified OTA r'+revision];if(old.old)args.push('-p',old.old);
 const next=git(...args);assert(hex40(next),'Invalid pointer commit');
 git('push','--force-with-lease='+PTR+':'+old.old,'origin',next+':'+PTR);
 assert(currentPointer()===next,'Pointer CAS verification failed');
 console.log('Verified immutable OTA release and dedicated manifest pointer: '+tag);
}
function materialize(temp,dir){
 assert(process.env.GITHUB_REPOSITORY===REPO&&process.env.GITHUB_REF==='refs/heads/main'&&main()===process.env.GITHUB_SHA,'Only exact main Pages can materialize');
 assert(!fs.existsSync(path.join(dir,'updates','manifest.json')),'Unexpected baked publication manifest');
 if(!currentPointer())return;
 const ptr=pointer(publicKeys(),temp,{allowExpired:true});
 assert(main()===process.env.GITHUB_SHA,'Main moved');
 fs.mkdirSync(path.join(dir,'updates'),{recursive:true});fs.writeFileSync(path.join(dir,'updates','manifest.json'),ptr.b,{flag:'wx'});
}
function verifyLive(temp){const ptr=pointer(publicKeys(),temp,{allowExpired:true});assert(ptr.m,'Missing published pointer');const live=get(PUBLIC,path.join(temp,'live.json'),32768);assert(live.equals(ptr.b),'Pages manifest not exact pointer');console.log('Public Pages manifest verified revision '+ptr.m.revision)}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'photolayra-ota-'));
 try{const cmd=process.argv[2];if(cmd==='publish')publish(temp);else if(cmd==='materialize')materialize(temp,process.argv[3]);else if(cmd==='verify-live')verifyLive(temp);else throw Error('Unknown command')}
 finally{fs.rmSync(temp,{recursive:true,force:true})}
}
export {parseManifest,publicKeys,ownerKeys,assertAPK};
