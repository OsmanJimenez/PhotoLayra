import fs from 'node:fs';
import path from 'node:path';
import {assert,sha} from './contract.mjs';
import {cert} from './inspect.mjs';
const env=process.env;
assert(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY==='OsmanJimenez/PhotoLayra'&&env.GITHUB_EVENT_NAME==='pull_request'&&/^refs\/pull\/[1-9]\d*\/merge$/.test(env.GITHUB_REF||''),'Fixture proof only for PR');
const proof=JSON.parse(fs.readFileSync(path.join(env.RUNNER_TEMP,'isolated-owner-apk-fixture-proof.json'),'utf8'));
const app='android/app/build/outputs/apk/debug/app-debug.apk',test='android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk',signer=path.join(env.ANDROID_HOME,'build-tools/36.0.0/apksigner');
assert(proof.fixture===true&&proof.channel==='qa-fixture-not-publishable'&&Number(env.GITHUB_RUN_ID)===proof.runId&&Number(env.GITHUB_RUN_ATTEMPT)===proof.attempt,'Fixture proof mismatch');
for(const [apk,record] of [[app,proof.app],[test,proof.instrumentation]]){const b=fs.readFileSync(apk);assert(b.length===record.bytes&&sha(b)===record.sha256&&cert(signer,apk)===proof.certificateSha256,'AOSP APK bytes changed')}
const log=fs.readFileSync(path.join(env.RUNNER_TEMP,'lumaplexa-instrumentation.log'),'utf8');
const expected=env.PHOTOLAYRA_OTA_FIXTURE==='true'?3:2;
assert(log.includes('OK ('+expected+' tests)')&&!/FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed/.test(log),'Actual AOSP test proof absent');
fs.unlinkSync(path.join(env.RUNNER_TEMP,'isolated-owner-apk-fixture-proof.json'));
console.log('Exact isolated ephemeral signer APK+test passed AOSP ('+expected+' tests); publication disabled.');
