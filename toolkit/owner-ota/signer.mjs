// Minimal audited signing core: no process environment, filesystem, subprocess,
// fetch, product imports, package manager, or network. A future protected
// signing runner calls this only after independent plan approval and trusted
// provenance collection; this prototype has no production CLI or workflow.
import {createHash,createPublicKey,randomBytes,createCipheriv,privateEncrypt,publicDecrypt,createDecipheriv,constants,sign,verify} from 'node:crypto';
import {contractFor} from './registry.mjs';
import {assertWebZip,digest,semver} from './validate.mjs';
const assert=(v,msg)=>{if(!v)throw Error(msg)};
const hash=b=>createHash('sha256').update(b).digest();
const h40=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
const h64=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const pos=n=>Number.isSafeInteger(n)&&n>0;
const newer=(a,b)=>{const A=a.split('.').map(Number),B=b.split('.').map(Number);for(let i=0;i<3;i++)if(A[i]!==B[i])return A[i]>B[i];return false};
const fields=['repo','commit','tree','qaRun','qaAttempt','webZipSha256','webZipBytes','nativeCommit','nativeVersion','nativeCode','apkSha256','certificateSha256','rsaPublicSha256','manifestPublicSha256','revision','previousRevision','previousVersion','version','issuedAt','expiresAt'];
function exactPlan(plan){
 assert(plan&&Object.keys(plan).sort().join()===fields.slice().sort().join(),'Plan fields invalid');
 // Deterministic serialization over a fixed field order, primitive values only.
 const clean={};for(const k of fields){const v=plan[k];assert(typeof v==='string'||Number.isSafeInteger(v),'Plan value invalid');clean[k]=v}
 return Buffer.from(JSON.stringify(clean));
}
export function planDigest(plan){return digest(exactPlan(plan))}
export function signApprovedBundle(plan,expectedPlanDigest,inputs,privateKeys){
 const c=contractFor(plan.repo);
 assert(h64(expectedPlanDigest)&&planDigest(plan)===expectedPlanDigest,'Owner-approved immutable plan hash mismatch');
 assert(h40(plan.commit)&&h40(plan.tree)&&h40(plan.nativeCommit)&&pos(plan.qaRun)&&pos(plan.qaAttempt)&&h64(plan.webZipSha256)&&pos(plan.webZipBytes)&&h64(plan.apkSha256)&&h64(plan.certificateSha256)&&h64(plan.rsaPublicSha256)&&h64(plan.manifestPublicSha256),'Missing approved provenance');
 assert(plan.nativeCode===c.nativeCode&&semver(plan.nativeVersion)&&semver(plan.version)&&semver(plan.previousVersion)&&newer(plan.version,plan.nativeVersion)&&newer(plan.version,plan.previousVersion)&&pos(plan.revision)&&Number.isSafeInteger(plan.previousRevision)&&plan.previousRevision>=0&&plan.revision>plan.previousRevision,'Nonmonotonic or incompatible plan');
 const now=Math.floor(Date.now()/1000);assert(pos(plan.issuedAt)&&pos(plan.expiresAt)&&plan.issuedAt<=now+300&&plan.expiresAt>now&&plan.expiresAt>plan.issuedAt&&plan.expiresAt-plan.issuedAt<=2592000,'Invalid manifest validity');
 // Validated provenance objects from secretless stage. The caller independently
 // attests their source and approved plan digest; shape checks alone aren't trust.
 const {qa,apk,zip}=inputs;
 assert(qa?.repo===plan.repo&&qa.commit===plan.commit&&qa.tree===plan.tree&&qa.qaRun===plan.qaRun&&qa.qaAttempt===plan.qaAttempt,'QA plan mismatch');
 for(const name of ['nativeCommit','nativeVersion','nativeCode','apkSha256','certificateSha256','rsaPublicSha256','manifestPublicSha256'])assert(apk?.[name]===plan[name],'APK plan mismatch');
 assert(apk.repo===plan.repo&&apk.enabled===true&&apk.channel===c.channel&&apk.dataSchema===c.dataSchema,'APK contract mismatch');
 assert(Buffer.isBuffer(zip)&&zip.length===plan.webZipBytes,'Web ZIP plan size mismatch');
 assertWebZip(plan.repo,zip,plan.webZipSha256);
 // No private PEM strings are accepted from inputs or artifact JSON.
 const rsa=privateKeys.rsa,ec=privateKeys.ec;
 assert(rsa?.type==='private'&&rsa.asymmetricKeyType==='rsa'&&rsa.asymmetricKeyDetails.modulusLength===2048&&ec?.type==='private'&&ec.asymmetricKeyType==='ec'&&ec.asymmetricKeyDetails.namedCurve==='prime256v1','Invalid protected signing keys');
 const rsaPublic=createPublicKey(rsa),ecPublic=createPublicKey(ec);
 assert(digest(rsaPublic.export({type:'pkcs1',format:'der'}))===plan.rsaPublicSha256&&digest(ecPublic.export({type:'spki',format:'der'}))===plan.manifestPublicSha256,'Owner signing key anchors mismatch');
 const session=randomBytes(16),iv=randomBytes(16);
 let recoveredSession;
 try{
  const cipher=createCipheriv('aes-128-cbc',session,iv),bytes=Buffer.concat([cipher.update(zip),cipher.final()]);
  assert(bytes.length<=c.maxZip,'Encrypted bundle exceeds limit');
  const plainSha=hash(zip),encryptedSha=hash(bytes),enc=data=>privateEncrypt({key:rsa,padding:constants.RSA_PKCS1_PADDING},data);
  const checksumV4=enc(Buffer.concat([plainSha,encryptedSha])).toString('hex');
  const sessionKey=iv.toString('base64')+':'+enc(session).toString('base64');
  const tag='ota-v'+plan.version+'-r'+plan.revision+'-'+plan.commit.slice(0,12);
  const asset=c.repo.split('/')[1]+'-ota-'+plan.version+'-r'+plan.revision+'.zip.enc';
  const manifest={protocol:c.protocol,applicationId:c.applicationId,channel:c.channel,dataSchema:c.dataSchema,revision:plan.revision,version:plan.version,commit:plan.commit,nativeMin:c.nativeCode,nativeMax:c.nativeCode,issuedAt:plan.issuedAt,expiresAt:plan.expiresAt,bytes:bytes.length,sha256:encryptedSha.toString('hex'),plainSha256:plainSha.toString('hex'),checksumV4,sessionKey,url:c.releaseRoot+tag+'/'+asset};
  const payload=Buffer.from(JSON.stringify(manifest)),sig=sign('sha256',payload,{key:ec,dsaEncoding:'der'});
  const dec=data=>publicDecrypt({key:rsaPublic,padding:constants.RSA_PKCS1_PADDING},data);
  recoveredSession=dec(Buffer.from(sessionKey.split(':')[1],'base64'));
  const decipher=createDecipheriv('aes-128-cbc',recoveredSession,iv),recovered=Buffer.concat([decipher.update(bytes),decipher.final()]);
  assert(recovered.equals(zip)&&dec(Buffer.from(checksumV4,'hex')).equals(Buffer.concat([plainSha,encryptedSha]))&&verify('sha256',payload,ecPublic,sig),'Independent V4 round-trip failed');
  return Object.freeze({tag,asset,bytes,envelope:Buffer.from(JSON.stringify({payload:payload.toString('base64url'),signature:sig.toString('base64url')}))});
 }finally{session.fill(0);recoveredSession?.fill(0)}
}
