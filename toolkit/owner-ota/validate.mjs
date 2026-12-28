import {createHash} from 'node:crypto';
import {inflateRawSync,crc32} from 'node:zlib';
import {contractFor} from './registry.mjs';
const assert=(v,msg)=>{if(!v)throw Error(msg)};
export const digest=b=>createHash('sha256').update(b).digest('hex');
const hex40=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const hex64=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export const semver=s=>typeof s==='string'&&/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(s);
const boundedInt=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>0&&n<=max;
const same=(a,b)=>a===b;
const nativeAsset=c=>c.id==='photolayra'?'PhotoLayra':c.id==='markora'?'Markora':'Ritvena';

// This is validation of externally collected GitHub API/checkout evidence, not
// an API client. A read-only collector must retrieve each artifact from the
// named successful run and independently compute its outer archive digest.
export function assertQA(repo,run,jobs,artifacts,exact){
 const c=contractFor(repo);
 assert(hex40(exact?.commit)&&hex40(exact?.tree),'Invalid expected exact tree');
 assert(run?.repository===repo&&run.path===c.workflow&&run.event==='pull_request'&&run.conclusion==='success'&&boundedInt(run.id)&&boundedInt(run.attempt),'Invalid source QA run');
 assert(hex40(run.headSha)&&run.headTree===exact.tree,'PR tree differs from target');
 assert(Array.isArray(jobs)&&Array.isArray(artifacts),'Missing jobs/evidence');
 for(const name of c.qa){
   const matching=jobs.filter(j=>j.name===name&&j.runId===run.id&&j.attempt===run.attempt);
   assert(matching.length===1&&matching[0].conclusion==='success'&&boundedInt(matching[0].id),'Missing exact successful QA job '+name);
   const es=artifacts.filter(a=>a.name===name+'-tree-evidence'&&a.runId===run.id&&a.attempt===run.attempt&&a.jobId===matching[0].id);
   assert(es.length===1,'Missing unique job tree artifact '+name);
   const a=es[0],e=a.payload;
   assert(boundedInt(a.id)&&hex64(a.apiSha256)&&same(a.apiSha256,a.observedArchiveSha256)&&a.expired===false,'Artifact provenance/digest invalid');
   assert(e?.repo===repo&&e.runId===run.id&&e.attempt===run.attempt&&e.job===name&&e.checkoutCommit===run.headSha&&e.checkoutTree===exact.tree,'Actual checkout differs from exact tree');
   if(name==='ota-fixture'||name==='android')assert(e.runtime==='passed'&&boundedInt(e.tests)&&e.device==='aosp','Mandatory real AOSP not proven');
   else assert(e.runtime==='passed','Web QA not proven');
 }
 return Object.freeze({repo,commit:exact.commit,tree:exact.tree,qaRun:run.id,qaAttempt:run.attempt});
}

// Require actual APK inspection (fresh trusted apksigner/aapt/ZIP inspection),
// NOT only a text manifest claiming signer. The collector must derive
// inspection from these exact bytes and separately verify official release.
export function assertOwnerApk(repo,meta,bytes,inspection,expected){
 const c=contractFor(repo),name=nativeAsset(c);
 assert(Buffer.isBuffer(bytes)&&boundedInt(bytes.length,100*1024*1024)&&meta?.apk?.sha256===digest(bytes)&&meta.apk.bytes===bytes.length,'APK bytes/hash mismatch');
 assert(meta.name===name&&meta.channel==='beta-debug'&&meta.applicationId===c.applicationId&&meta.versionCode===c.nativeCode&&semver(meta.version)&&hex40(meta.commit)&&meta.commit===expected.nativeCommit,'Wrong product/native base');
 const tag='v'+meta.version+'-beta.'+meta.commit.slice(0,12),file=name+'-'+meta.version+'-debug.apk';
 assert(meta.tag===tag&&meta.apk.file===file&&meta.apk.url===c.releaseRoot+tag+'/'+file&&expected.releaseTag===tag&&expected.releaseTagCommit===meta.commit,'Wrong native release asset/tag');
 assert(hex64(expected.certificateSha256)&&hex64(expected.rsaPublicSha256)&&hex64(expected.manifestPublicSha256)&&meta.certificateSha256===expected.certificateSha256,'Owner key evidence mismatch');
 const a=meta.webLiveUpdate;
 const anchors={enabled:true,channel:c.channel,protocol:c.protocol,dataSchema:c.dataSchema,rsaPublicSha256:expected.rsaPublicSha256,manifestPublicSha256:expected.manifestPublicSha256};
 const exactObject=(x,y)=>x&&Object.keys(x).sort().join()===Object.keys(y).sort().join()&&Object.keys(y).every(k=>x[k]===y[k]);
 assert(exactObject(a,anchors),'Native OTA capability mismatch');
 assert(inspection?.apkSha256===meta.apk.sha256&&inspection.apksignerVerified===true&&inspection.signerCount===1&&inspection.certificateSha256===expected.certificateSha256&&inspection.applicationId===c.applicationId&&inspection.versionCode===c.nativeCode&&inspection.versionName===meta.version&&inspection.origin===c.origin,'Actual APK signer/package/version/origin mismatch');
 assert(exactObject(inspection.ota,anchors)&&inspection.localOnly===true&&inspection.remoteAutoUpdate===false&&inspection.updateUrl===''&&inspection.channelUrl===''&&inspection.statsUrl===''&&inspection.httpsOnly===true&&!inspection.fixture,'Actual APK native OTA policy mismatch');
 return Object.freeze({repo,pkg:c.applicationId,nativeCode:c.nativeCode,nativeCommit:meta.commit,nativeVersion:meta.version,tag,apkSha256:meta.apk.sha256,certificateSha256:expected.certificateSha256,...anchors});
}

function webPath(name){
 return /^(?:[A-Za-z0-9][A-Za-z0-9._/-]*)$/.test(name)&&name.split('/').every(x=>x&&x!=='.'&&x!=='..')&&/\.(?:html|js|mjs|css|json|webmanifest|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|txt|map)$/.test(name)&&!(/^updates\//.test(name))&&!/(?:^|\/)(?:ngsw(?:-worker)?\.js|ngsw\.json|safety-worker\.js|worker-basic\.min\.js)$/.test(name)
}
// Deliberately accepts only the canonical, regular-file ZIP32 produced by
// secretless builder; no archives with extras, descriptors, links, duplicate
// paths, appended content, or concealed bytes. Decompress bounded before key use.
export function assertWebZip(repo,zip,expectedSha){
 const c=contractFor(repo);
 assert(Buffer.isBuffer(zip)&&zip.length>=22&&zip.length+16<=c.maxZip&&hex64(expectedSha)&&digest(zip)===expectedSha,'Web ZIP bytes/digest/limit');
 const end=zip.length-22;assert(zip.readUInt32LE(end)===0x06054b50&&zip.readUInt16LE(end+4)===0&&zip.readUInt16LE(end+6)===0&&zip.readUInt16LE(end+20)===0,'ZIP32 EOCD invalid');
 const count=zip.readUInt16LE(end+10),cs=zip.readUInt32LE(end+12),co=zip.readUInt32LE(end+16);
 assert(count===zip.readUInt16LE(end+8)&&boundedInt(count,c.maxFiles)&&co+cs===end,'ZIP directory mismatch');
 let at=co,offset=0,total=0,index=null;const names=new Set();
 for(let i=0;i<count;i++){
  assert(at+46<=end&&zip.readUInt32LE(at)===0x02014b50,'ZIP central invalid');
  const flags=zip.readUInt16LE(at+8),method=zip.readUInt16LE(at+10),crc=zip.readUInt32LE(at+16),compressed=zip.readUInt32LE(at+20),size=zip.readUInt32LE(at+24),n=zip.readUInt16LE(at+28),extra=zip.readUInt16LE(at+30),comment=zip.readUInt16LE(at+32),disk=zip.readUInt16LE(at+34),mode=zip.readUInt32LE(at+38)>>>16,local=zip.readUInt32LE(at+42);
  assert(flags===0&&(method===0||method===8)&&n>0&&n<=255&&extra===0&&comment===0&&disk===0&&((mode&0o170000)===0o100000)&&local===offset&&at+46+n<=end,'ZIP central entry policy');
  const filename=zip.subarray(at+46,at+46+n).toString('ascii');
  assert(Buffer.from(filename,'ascii').equals(zip.subarray(at+46,at+46+n))&&webPath(filename)&&!names.has(filename.toLowerCase()),'Unsafe/duplicate ZIP path');
  names.add(filename.toLowerCase());at+=46+n;
  assert(local+30+n+compressed<=co&&zip.readUInt32LE(local)===0x04034b50,'ZIP local entry invalid');
  assert(zip.readUInt16LE(local+6)===flags&&zip.readUInt16LE(local+8)===method&&zip.readUInt32LE(local+14)===crc&&zip.readUInt32LE(local+18)===compressed&&zip.readUInt32LE(local+22)===size&&zip.readUInt16LE(local+26)===n&&zip.readUInt16LE(local+28)===0&&zip.subarray(local+30,local+30+n).equals(Buffer.from(filename,'ascii')),'ZIP local/central mismatch');
  total+=size;assert(total<=c.maxExpanded,'ZIP expansion bound');
  offset=local+30+n+compressed;
  const part=zip.subarray(local+30+n,offset);
  const raw=method===8?inflateRawSync(part,{maxOutputLength:Math.max(1,size)}):part;
  assert(raw.length===size&&crc32(raw)===crc,'ZIP content/CRC mismatch');
  if(filename.endsWith('.html')){
    const html=raw.toString('utf8');assert(!/photolayra-ota-fixture|markora-ota-fixture|ritvena-ota-fixture/i.test(html),'Fixture marker in production HTML');
    if(filename==='index.html')index=html;
  }
 }
 assert(at===end&&offset===co&&index&&/<base\b[^>]*href=["']\/["']/i.test(index)&&index.includes('<'+c.selector+'>'),'ZIP missing exact root app or contains hidden content');
 return Object.freeze({repo,sha256:expectedSha,bytes:zip.length,files:count,expandedBytes:total});
}
