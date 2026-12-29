import {createHash} from 'node:crypto';
const freeze=Object.freeze;
const products=freeze({
 'OsmanJimenez/PhotoLayra':freeze({name:'PhotoLayra',id:'dev.osmanjimenez.lumaplexa',version:'1.5.0',code:6,schema:2,origin:'https://localhost',legacyCode:4,legacyCert:'5a68aa6fb65cef1a67ee40f7184cd46a7543b9daba4ee399677638387b2be346',runtimeVerified:true}),
 'OsmanJimenez/Markora':freeze({name:'Markora',id:'dev.osmanjimenez.markora',version:'0.1.0',code:2,schema:1,origin:'https://localhost',legacyCode:1,legacyCert:'917990d9553ac7ab5c6734cd677cf7c688dc3b1a73f47180f74daa664efb100c',runtimeVerified:true}),
 'OsmanJimenez/Ritvena':freeze({name:'Ritvena',id:'dev.osmanjimenez.ritvena',version:'0.1.0',code:2,schema:1,origin:'https://localhost',legacyCode:1,legacyCert:'38df8f2d97401ad8864e69b92560a6f54555498e3fb032aaf3588e02f3b0cf44',runtimeVerified:false})
});
export const assert=(x,m)=>{if(!x)throw Error(m)};
export const sha=b=>createHash('sha256').update(b).digest('hex');
export const hex40=s=>typeof s==='string'&&/^[0-9a-f]{40}$/.test(s);
export const hex64=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const bytes=n=>Number.isSafeInteger(n)&&n>0&&n<=100*1024*1024;
export function product(repo){assert(Object.hasOwn(products,repo),'Product not approved');return products[repo]}
export function exact(o,keys){assert(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join()===keys.slice().sort().join(),'Unexpected evidence fields')}
export function assertDispatch(env){
 const p=product(env.GITHUB_REPOSITORY);
 assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&env.PUBLISH_APK==='true','Explicit main dispatch required');
 assert(env.ANDROID_STABLE_BETA_ENABLED==='true'&&env.ANDROID_LEGACY_MIGRATION_ACK==='true'&&hex64(env.ANDROID_SIGNING_CERT_SHA256)&&hex40(env.GITHUB_SHA),'Owner opt-in, migration and expected cert required');
 assert(p.runtimeVerified,'Product runtime not yet verified');return p;
}
export function assertOta(a,p){
 exact(a,['enabled','channel','protocol','dataSchema','rsaPublicSha256','manifestPublicSha256']);
 assert(a.enabled===false?a.channel==='disabled'&&[a.protocol,a.dataSchema,a.rsaPublicSha256,a.manifestPublicSha256].every(x=>x===null):a.enabled===true&&a.channel==='sideload'&&a.protocol===1&&a.dataSchema===p.schema&&hex64(a.rsaPublicSha256)&&hex64(a.manifestPublicSha256),'Incorrect OTA declaration');
}
export function payloadProof(plan,expected,repo,commit){
 exact(plan,['repository','commit','tree','runId','attempt','artifactId','artifactSha256','app','instrumentation','ota','fixture']);
 assert(plan.repository===repo&&plan.commit===commit&&hex40(commit)&&hex40(plan.tree)&&[plan.runId,plan.attempt,plan.artifactId].every(x=>Number.isSafeInteger(x)&&x>0)&&hex64(plan.artifactSha256)&&plan.fixture===false,'Invalid build provenance');
 for(const k of ['app','instrumentation']){exact(plan[k],['sha256','bytes']);assert(hex64(plan[k].sha256)&&bytes(plan[k].bytes),'Invalid candidate metadata')}
 const p=product(repo);assertOta(plan.ota,p);
 // The plan file itself is hashed independently (exact bytes, not reserialized).
 assert(hex64(expected),'Missing approved plan SHA');return p;
}
export function assertBytes(b,record){assert(Buffer.isBuffer(b)&&b.length===record.bytes&&sha(b)===record.sha256,'Candidate APK bytes differ from approved plan')}
export function assertPublishEvidence(meta,qa,repo,commit,actual){
 const p=product(repo);
 assert(p.runtimeVerified&&meta.repository===repo&&meta.commit===commit&&meta.channel==='beta-owner-signed-debug'&&meta.fixture===false&&meta.applicationId===p.id&&meta.versionCode===p.code&&meta.version===p.version&&hex64(meta.certificateSha256),'Invalid signed APK release metadata');
 assertOta(meta.webLiveUpdate,p);for(const k of ['app','instrumentation']){exact(meta[k],['bytes','sha256']);assert(bytes(meta[k].bytes)&&hex64(meta[k].sha256),'Invalid signed APK hashes')}
 assert(actual.sha256===meta.app.sha256&&actual.bytes===meta.app.bytes&&actual.certificateSha256===meta.certificateSha256&&actual.signers===1,'Actual signed APK evidence mismatch');
 assert(qa.repository===repo&&qa.commit===commit&&qa.runId===meta.runId&&qa.attempt===meta.attempt&&qa.conclusion==='success'&&qa.runtime==='passed'&&qa.device==='aosp'&&Number.isSafeInteger(qa.tests)&&qa.tests>0&&qa.appSha256===meta.app.sha256&&qa.instrumentationSha256===meta.instrumentation.sha256&&qa.certificateSha256===meta.certificateSha256,'Exact signed AOSP evidence absent');
 return p;
}
export function assertFixtureEnv(env){
 assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='OsmanJimenez/PhotoLayra'&&env.GITHUB_EVENT_NAME==='pull_request'&&/^refs\/pull\/[1-9]\d*\/merge$/.test(env.GITHUB_REF||''),'Fixture restricted to actual PhotoLayra pull_request');
 assert(env.PUBLISH_APK!=='true'&&!env.ANDROID_KEYSTORE_BASE64&&!env.ANDROID_KEYSTORE_PASSWORD&&!env.ANDROID_KEY_PASSWORD,'Fixture cannot access owner signing inputs');
}
