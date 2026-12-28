import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {contractFor,PRODUCTS} from '../toolkit/owner-ota/registry.mjs';
import {assertQA,assertOwnerApk,assertWebZip,digest} from '../toolkit/owner-ota/validate.mjs';
import {planDigest,signApprovedBundle} from '../toolkit/owner-ota/signer.mjs';
// Existing product fixture ZIP builder used in this synthetic test only;
// the protected signer does not import it, run product code, or build.
import {zipWeb} from '../scripts/prepare-ota-fixtures.mjs';
const repo='OsmanJimenez/PhotoLayra',commit='a'.repeat(40),tree='b'.repeat(40),nativeCommit='c'.repeat(40),cert='d'.repeat(64);
const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const rsaHash=digest(rsa.publicKey.export({type:'pkcs1',format:'der'})),ecHash=digest(ec.publicKey.export({type:'spki',format:'der'}));
const c=contractFor(repo);
const run={repository:repo,path:c.workflow,event:'pull_request',conclusion:'success',id:42,attempt:1,headSha:commit,headTree:tree};
const jobs=c.qa.map((name,i)=>({name,id:i+1,runId:42,attempt:1,conclusion:'success'}));
const artifacts=jobs.map(j=>({id:j.id+10,name:j.name+'-tree-evidence',runId:42,attempt:1,jobId:j.id,apiSha256:'a'.repeat(64),observedArchiveSha256:'a'.repeat(64),expired:false,payload:{repo,runId:42,attempt:1,job:j.name,checkoutCommit:commit,checkoutTree:tree,runtime:'passed',tests:2,device:'aosp'}}));
const nativeVersion='1.4.0',tag='v1.4.0-beta.'+nativeCommit.slice(0,12),apkBytes=Buffer.from('synthetic APK fixture, not actual APK');
const ota={enabled:true,channel:'sideload',protocol:1,dataSchema:2,rsaPublicSha256:rsaHash,manifestPublicSha256:ecHash};
const meta={name:'PhotoLayra',version:nativeVersion,versionCode:5,tag,commit:nativeCommit,applicationId:c.applicationId,channel:'beta-debug',certificateSha256:cert,webLiveUpdate:ota,apk:{file:'PhotoLayra-1.4.0-debug.apk',url:c.releaseRoot+tag+'/PhotoLayra-1.4.0-debug.apk',bytes:apkBytes.length,sha256:digest(apkBytes)}};
const inspection={apkSha256:digest(apkBytes),apksignerVerified:true,signerCount:1,certificateSha256:cert,applicationId:c.applicationId,versionCode:5,versionName:nativeVersion,origin:c.origin,ota,localOnly:true,remoteAutoUpdate:false,updateUrl:'',channelUrl:'',statsUrl:'',httpsOnly:true,fixture:false};
const expected={nativeCommit,releaseTag:tag,releaseTagCommit:nativeCommit,certificateSha256:cert,rsaPublicSha256:rsaHash,manifestPublicSha256:ecHash};
const zip=zipWeb(new Map([['index.html',Buffer.from('<html><head><base href="/"></head><body><lm-root></lm-root></body></html>')],['main.js',Buffer.from('console.log("synthetic")')]]));
test('registry has exact product boundaries and rejects unavailable contracts',()=>{
 assert.equal(Object.keys(PRODUCTS).length,3);
 assert.equal(contractFor('OsmanJimenez/Markora',{requireReady:false}).selector,'mk-root');
 assert.equal(contractFor('OsmanJimenez/Ritvena',{requireReady:false}).dataSchema,null);
 assert.throws(()=>contractFor('OsmanJimenez/Markora'));assert.throws(()=>contractFor('OsmanJimenez/Ritvena'));assert.throws(()=>contractFor('https://evil.example'));assert.throws(()=>contractFor('__proto__'));
});
test('exact QA tree, artifact digest, attempt and genuine runtime',()=>{
 assertQA(repo,run,jobs,artifacts,{commit,tree});
 const copy=structuredClone(artifacts);copy[2].payload.runtime='skipped';assert.throws(()=>assertQA(repo,run,jobs,copy,{commit,tree}));
 copy[2].payload.runtime='passed';copy[2].payload.checkoutTree='f'.repeat(40);assert.throws(()=>assertQA(repo,run,jobs,copy,{commit,tree}));
 copy[2].payload.checkoutTree=tree;copy[2].apiSha256='b'.repeat(64);assert.throws(()=>assertQA(repo,run,jobs,copy,{commit,tree}));
 assert.throws(()=>assertQA(repo,{...run,attempt:2},jobs,artifacts,{commit,tree}));
});
test('APK bytes and independently inspected actual signature/policy required',()=>{
 assertOwnerApk(repo,meta,apkBytes,inspection,expected);
 assert.throws(()=>assertOwnerApk(repo,meta,apkBytes,{...inspection,apksignerVerified:false},expected));
 assert.throws(()=>assertOwnerApk(repo,meta,apkBytes,{...inspection,certificateSha256:'e'.repeat(64)},expected));
 assert.throws(()=>assertOwnerApk(repo,meta,Buffer.from('wrong'),inspection,expected));
 assert.throws(()=>assertOwnerApk(repo,meta,apkBytes,{...inspection,fixture:true},expected));
 assert.throws(()=>assertOwnerApk(repo,meta,apkBytes,{...inspection,updateUrl:'https://evil.example'},expected));
});
test('strict regular web archive, root, fixture, SW and hidden bytes checks',()=>{
 assert.equal(assertWebZip(repo,zip,digest(zip)).files,2);
 assert.throws(()=>assertWebZip(repo,zip,'a'.repeat(64)));
 const invalid=zipWeb(new Map([['index.html',Buffer.from('<html><head><base href="/"><meta name="photolayra-ota-fixture"></head><body><lm-root></lm-root></body></html>')]]));
 assert.throws(()=>assertWebZip(repo,invalid,digest(invalid)));
 const sw=zipWeb(new Map([['index.html',Buffer.from('<base href="/"><lm-root></lm-root>')],['ngsw-worker.js',Buffer.from('x')]]));
 assert.throws(()=>assertWebZip(repo,sw,digest(sw)));
 const append=Buffer.concat([zip,Buffer.from('x')]);assert.throws(()=>assertWebZip(repo,append,digest(append)));
});
test('protected signer accepts only exact digest-approved plan + independently validated input and matching keys',()=>{
 const qa=assertQA(repo,run,jobs,artifacts,{commit,tree}),apk=assertOwnerApk(repo,meta,apkBytes,inspection,expected),now=Math.floor(Date.now()/1000);
 const plan={repo,commit,tree,qaRun:qa.qaRun,qaAttempt:qa.qaAttempt,webZipSha256:digest(zip),webZipBytes:zip.length,nativeCommit,nativeVersion,nativeCode:5,apkSha256:meta.apk.sha256,certificateSha256:cert,rsaPublicSha256:rsaHash,manifestPublicSha256:ecHash,revision:7,previousRevision:6,version:'1.4.7',previousVersion:'1.4.6',issuedAt:now-10,expiresAt:now+86400};
 const keys={rsa:rsa.privateKey,ec:ec.privateKey};
 const r=signApprovedBundle(plan,planDigest(plan),{qa,apk,zip},keys);
 assert.equal(r.tag,'ota-v1.4.7-r7-'+commit.slice(0,12));assert.equal(r.asset,'PhotoLayra-ota-1.4.7-r7.zip.enc');
 const m=JSON.parse(Buffer.from(JSON.parse(r.envelope.toString()).payload,'base64url').toString());assert.equal(m.sha256,digest(r.bytes));assert.equal(m.plainSha256,digest(zip));
 assert.throws(()=>signApprovedBundle({...plan,version:'1.4.8'},planDigest(plan),{qa,apk,zip},keys));
 const old={...plan,revision:6};assert.throws(()=>signApprovedBundle(old,planDigest(old),{qa,apk,zip},keys));
 assert.throws(()=>signApprovedBundle(plan,planDigest(plan),{qa:{...qa,tree:'0'.repeat(40)},apk,zip},keys));
});
