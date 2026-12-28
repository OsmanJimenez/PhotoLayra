import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash} from 'node:crypto';
import {zipWeb,bundleFixture} from '../scripts/prepare-ota-fixtures.mjs';
import {parseManifest,publicKeys,ownerKeys,assertAPK} from '../scripts/publish-ota.mjs';
const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const env={PHOTOLAYRA_OTA_RSA_PUBLIC_KEY:rsa.publicKey.export({type:'pkcs1',format:'pem'}),PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY:ec.publicKey.export({type:'spki',format:'der'}).toString('base64url')};
const p=publicKeys(env),commit='a'.repeat(40),now=Math.floor(Date.now()/1000);
test('owner keys must correspond to immutable public anchors',()=>{
 const e={...env,PHOTOLAYRA_OTA_RSA_PRIVATE_KEY:rsa.privateKey.export({type:'pkcs1',format:'pem'}),PHOTOLAYRA_OTA_MANIFEST_PRIVATE_KEY:ec.privateKey.export({type:'pkcs8',format:'pem'})};
 assert(ownerKeys(p,e).rsa.privateKey);assert.throws(()=>ownerKeys({...p,ecHash:'0'.repeat(64)},e));
});
test('production manifest authenticates exact V4 encrypted web bundle',()=>{
 const zip=zipWeb(new Map([['index.html',Buffer.from('<html>ok</html>')]]));
 const b=bundleFixture(zip,'1.4.8',7,commit,rsa,ec,now);
 const m=parseManifest(Buffer.from(b.envelope),p);assert.equal(m.revision,7);assert.equal(m.sha256,createHash('sha256').update(b.bytes).digest('hex'));
 const obj=JSON.parse(b.envelope);obj.signature=obj.signature.replace(/^./,obj.signature[0]==='A'?'B':'A');assert.throws(()=>parseManifest(Buffer.from(JSON.stringify(obj)),p));
});
test('owner APK manifest checks exact OTA anchor and persistent certificate',()=>{
 const cert='b'.repeat(64),tag='v1.4.0-beta.aaaaaaaaaaaa';
 const m={name:'PhotoLayra',version:'1.4.0',versionCode:5,tag,commit,applicationId:'dev.osmanjimenez.lumaplexa',channel:'beta-debug',certificateSha256:cert,signedWith:'owner-managed persistent Android beta certificate',apk:{file:'PhotoLayra-1.4.0-debug.apk',url:'https://github.com/OsmanJimenez/PhotoLayra/releases/download/'+tag+'/PhotoLayra-1.4.0-debug.apk',bytes:1024,sha256:'c'.repeat(64)},webLiveUpdate:{enabled:true,channel:'sideload',protocol:1,dataSchema:2,rsaPublicSha256:p.rsaHash,manifestPublicSha256:p.ecHash}};
 assert.doesNotThrow(()=>assertAPK(m,p,tag,cert));assert.throws(()=>assertAPK({...m,webLiveUpdate:{...m.webLiveUpdate,enabled:false}},p,tag,cert));assert.throws(()=>assertAPK(m,p,tag,'d'.repeat(64)));
});
