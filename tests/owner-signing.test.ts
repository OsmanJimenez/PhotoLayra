// Metadata contract tests only. The protected Android job separately verifies actual APK signatures.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {expectedOtaEvidence} from '../scripts/ota-apk-evidence.mjs';
import {assertOwnerSignedArtifact} from '../scripts/verify-signed-release.mjs';
const apk=Buffer.from('synthetic-fixture-not-a-real-apk');
const context={version:'1.4.0',versionCode:5,commit:'a'.repeat(40),fingerprint:'b'.repeat(64)};
const meta={webLiveUpdate:expectedOtaEvidence({}),applicationId:'dev.osmanjimenez.lumaplexa',version:'1.4.0',versionCode:5,channel:'beta-owner-signed-debug',commit:context.commit,certificateSha256:context.fingerprint,bytes:apk.length,apkSha256:createHash('sha256').update(apk).digest('hex')};
test('owner signed evidence pinned to expected fingerprint, native version and exact bytes',()=>{assert.deepEqual(assertOwnerSignedArtifact(meta,apk,context),meta);assert.ok(Object.isFrozen(assertOwnerSignedArtifact(meta,apk,context)));});
test('missing, extra or malformed signing evidence rejected',()=>{for(const invalid of [null,{},[],{...meta,extra:'untrusted'}])assert.throws(()=>assertOwnerSignedArtifact(invalid,apk,context));});
test('reject wrong certificate and missing expected fingerprint',()=>{assert.throws(()=>assertOwnerSignedArtifact({...meta,certificateSha256:'c'.repeat(64)},apk,context));assert.throws(()=>assertOwnerSignedArtifact(meta,apk,{...context,fingerprint:''}));});
test('reject wrong native commit/version/build, package, and ephemeral channel',()=>{for(const p of [{commit:'c'.repeat(40)},{version:'1.5.0'},{versionCode:4},{applicationId:'dev.fake'},{channel:'beta-debug'},{channel:'qa-fixture-not-publishable'}])assert.throws(()=>assertOwnerSignedArtifact({...meta,...p},apk,context));});
test('reject tampered or empty APK, false length and hash',()=>{for(const b of [Buffer.from('different'),Buffer.alloc(0)])assert.throws(()=>assertOwnerSignedArtifact(meta,b,context));assert.throws(()=>assertOwnerSignedArtifact({...meta,bytes:999},apk,context));assert.throws(()=>assertOwnerSignedArtifact({...meta,apkSha256:'d'.repeat(64)},apk,context));});

test('reject forged OTA capability or trust anchor evidence',()=>{assert.throws(()=>assertOwnerSignedArtifact({...meta,webLiveUpdate:{...meta.webLiveUpdate,enabled:true}},apk,context));assert.throws(()=>assertOwnerSignedArtifact({...meta,webLiveUpdate:{...meta.webLiveUpdate,rsaPublicSha256:'a'.repeat(64)}},apk,context));});
