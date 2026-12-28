import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const script=path.resolve(here,'../scripts/materialize-ota-runtime.mjs');
const run=(cwd,env={},args=[])=>spawnSync(process.execPath,[script,...args],{cwd,encoding:'utf8',env:{...process.env,PHOTOLAYRA_OTA_ENABLED:'false',PHOTOLAYRA_OTA_FIXTURE:'false',...env}});
test('ordinary build skips network, cache and config',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-disabled-'));
 try {const r=run(d);assert.equal(r.status,0,r.stderr);assert.deepEqual(fs.readdirSync(d),[]);} finally{fs.rmSync(d,{recursive:true,force:true});}
});
test('invalid native config fails closed before cache/network',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-invalid-'));
 try{fs.writeFileSync(path.join(d,'ota-product.json'),JSON.stringify({repo:'evil/x'}));const r=run(d,{PHOTOLAYRA_OTA_ENABLED:'true'});assert.notEqual(r.status,0);assert(!fs.existsSync(path.join(d,'.ota-runtime')));}
 finally{fs.rmSync(d,{recursive:true,force:true});}
});
test('offline unit missing cache fails closed',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-missing-'));
 try{fs.copyFileSync(path.resolve(here,'../docs/ota-toolkit-example/ota-product.json'),path.join(d,'ota-product.json'));const r=run(d,{},['--unit']);assert.notEqual(r.status,0);assert.match(r.stderr,/offline unit cache missing/);}
 finally{fs.rmSync(d,{recursive:true,force:true});}
});
