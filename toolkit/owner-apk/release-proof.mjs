// Pure release preparation: no network, GitHub token or key access. A trusted
// collector must derive AOSP/job/run proof from the official current workflow API
// and downloaded artifact, not accept JSON self-attestation.
import fs from 'node:fs';
import {assert,assertDispatch,assertPublishEvidence,sha} from './contract.mjs';
import {cert,inspectBadging,otaEvidence} from './inspect.mjs';
const env=process.env,p=assertDispatch(env);
assert(process.argv.length===5,'Usage: node release-proof.mjs signed-dir trusted-aosp-proof.json output-dir');
const [signed,proof,out]=process.argv.slice(2);
assert(!fs.existsSync(out),'Release output must be new');
const meta=JSON.parse(fs.readFileSync(signed+'/signed-proof.json','utf8')),qa=JSON.parse(fs.readFileSync(proof,'utf8'));
const sdk=env.ANDROID_HOME+'/build-tools/36.0.0',apk=signed+'/app.apk';
const b=fs.readFileSync(apk);
assert(b.length<=100*1024*1024&&meta.certificateSha256===env.ANDROID_SIGNING_CERT_SHA256&&meta.runId===Number(env.GITHUB_RUN_ID)&&meta.attempt===Number(env.GITHUB_RUN_ATTEMPT),'Unexpected owner evidence/run');
const actual={sha256:sha(b),bytes:b.length,certificateSha256:cert(sdk+'/apksigner',apk),signers:1};
assertPublishEvidence(meta,qa,env.GITHUB_REPOSITORY,env.GITHUB_SHA,actual);
inspectBadging(sdk+'/aapt',apk,p);
otaEvidence(apk,p,meta.webLiveUpdate,{rsa:env.OWNER_OTA_RSA_PUBLIC_KEY||'',ec:env.OWNER_OTA_MANIFEST_PUBLIC_KEY||''});
const tag='v'+p.version+'-beta.'+env.GITHUB_SHA.slice(0,12),name=p.name+'-'+p.version+'-debug.apk';
const manifest={name:p.name,applicationId:p.id,version:p.version,versionCode:p.code,channel:'beta-debug',tag,commit:meta.commit,certificateSha256:meta.certificateSha256,signedWith:'owner-managed persistent Android beta certificate',legacyCertificateSha256:p.legacyCert,requiresManualMigration:meta.requiresManualMigration,webLiveUpdate:meta.webLiveUpdate,apk:{file:name,url:'https://github.com/'+env.GITHUB_REPOSITORY+'/releases/download/'+tag+'/'+name,bytes:b.length,sha256:actual.sha256}};
fs.mkdirSync(out,{mode:0o700});
fs.writeFileSync(out+'/'+name,b,{flag:'wx'});fs.writeFileSync(out+'/'+name+'.sha256',actual.sha256+'  '+name+'\n',{flag:'wx'});fs.writeFileSync(out+'/apk-manifest.json',JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
console.log('Private release candidate prepared; no public release created.');
