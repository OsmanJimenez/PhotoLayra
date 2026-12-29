import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHash, verify } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { zipWeb, bundleFixture } from '../scripts/prepare-ota-fixtures.mjs';

const root=process.cwd();
const configPath=path.join(root,'capacitor.config.ts');
const otaKeys=()=> {
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048});
  const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  return {rsa,ec};
};
const cleanEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PHOTOLAYRA_OTA_')&&!['GITHUB_ACTIONS','GITHUB_EVENT_NAME','GITHUB_ENV'].includes(k)));
function configRun(env={}) {
  return spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',
    'import(process.argv[1]).then(m=>console.log(JSON.stringify(m.default)))',configPath], {
    env:{...cleanEnv(),...env},encoding:'utf8',
  });
}

test('ordinary native app excludes Capgo, no updater config',()=>{
  const r=configRun();
  assert.equal(r.status,0,r.stderr);
  const c=JSON.parse(r.stdout);
  assert(!c.android.includePlugins.includes('@capgo/capacitor-updater'));
  assert(!c.plugins.CapacitorUpdater);
});

test('rejects fixture activation and missing owner anchors',()=>{
  assert.notEqual(configRun({PHOTOLAYRA_OTA_ENABLED:'true'}).status,0);
  assert.notEqual(configRun({PHOTOLAYRA_OTA_ENABLED:'true',PHOTOLAYRA_OTA_CHANNEL:'play'}).status,0);
  assert.notEqual(configRun({PHOTOLAYRA_OTA_ENABLED:'true',PHOTOLAYRA_OTA_FIXTURE:'true'}).status,0);
});

test('locked sideload config with valid ephemeral public anchors',()=>{
  const {rsa,ec}=otaKeys();
  const env={
    PHOTOLAYRA_OTA_ENABLED:'true',
    PHOTOLAYRA_OTA_CHANNEL:'sideload',
    PHOTOLAYRA_OTA_RSA_PUBLIC_KEY:rsa.publicKey.export({type:'pkcs1',format:'pem'}).trim().replace(/\n/g,'\\n'),
    PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY:ec.publicKey.export({type:'spki',format:'der'}).toString('base64url'),
  };
  const r=configRun(env);
  assert.equal(r.status,0,r.stderr);
  const c=JSON.parse(r.stdout);
  assert(c.android.includePlugins.includes('@capgo/capacitor-updater'));
  assert.equal(c.plugins.CapacitorUpdater.photoLayraLocalOnly,true);
  assert.equal(c.plugins.CapacitorUpdater.autoUpdate,'off');
  assert.equal(c.plugins.CapacitorUpdater.updateUrl,'');
  assert.equal(c.plugins.CapacitorUpdater.channelUrl,'');
  assert.equal(c.plugins.CapacitorUpdater.statsUrl,'');
  assert.equal(c.plugins.CapacitorUpdater.appReadyTimeout,30000);
  assert.equal(c.plugins.CapacitorUpdater.allowPreview,false);
  assert.equal(c.plugins.CapacitorUpdater.allowModifyUrl,false);
  const f=configRun({...env,PHOTOLAYRA_OTA_FIXTURE:'true',GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request'});
  assert.equal(f.status,0,f.stderr);
  assert.equal(JSON.parse(f.stdout).plugins.CapacitorUpdater.appReadyTimeout,10000);
});

test('fixture ZIP validates bounds, AES/Capgo V4 and P-256 wire manifest',()=>{
  assert.throws(()=>zipWeb(new Map([['index.html',Buffer.from('x')],['../escape.js',Buffer.from('x')]])));
  assert.throws(()=>zipWeb(new Map([['index.html',Buffer.from('x')],['native.apk',Buffer.from('x')]])));
  const zip=zipWeb(new Map([['index.html',Buffer.from('<!doctype html><title>Fixture</title>')]]));
  assert.equal(zip.readUInt32LE(0),0x04034b50);
  assert.equal(zip.readUInt32LE(zip.length-22),0x06054b50);
  const {rsa,ec}=otaKeys();
  const commit='1234567890abcdef1234567890abcdef12345678';
  const {bytes,envelope}=bundleFixture(zip,'1.5.1',1,commit,rsa,ec,1800000000,86400,6);
  const old=JSON.parse(Buffer.from(JSON.parse(bundleFixture(zip,'1.4.1',1,commit,rsa,ec,1800000000).envelope).payload,'base64url').toString());
  assert.equal(old.nativeMin,5);assert.equal(old.nativeMax,5);
  assert.throws(()=>bundleFixture(zip,'1.5.1',1,commit,rsa,ec,1800000000,86400,7));
  const json=JSON.parse(envelope), payload=Buffer.from(json.payload,'base64url'), m=JSON.parse(payload.toString());
  assert(verify('sha256',payload,ec.publicKey,Buffer.from(json.signature,'base64url')));
  assert.equal(m.nativeMin,6);assert.equal(m.nativeMax,6);assert.equal(m.revision,1);
  assert.equal(m.bytes,bytes.length);assert.equal(bytes.length%16,0);
  assert.equal(m.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(m.plainSha256,createHash('sha256').update(zip).digest('hex'));
  assert.equal(m.checksumV4.length,512);assert.equal(m.sessionKey.length,369);
  assert.equal(m.url,'https://github.com/OsmanJimenez/PhotoLayra/releases/download/ota-v1.5.1-r1-1234567890ab/PhotoLayra-ota-1.5.1-r1.zip.enc');
});

test('fixture generator refuses invocation outside PR CI',()=>{
  const r=spawnSync(process.execPath,[path.join(root,'scripts/prepare-ota-fixtures.mjs')],{env:cleanEnv(),encoding:'utf8'});
  assert.notEqual(r.status,0);assert.match(r.stderr,/restricted to CI pull_request/);
  assert(fs.existsSync(path.join(root,'package-lock.json')));
});
