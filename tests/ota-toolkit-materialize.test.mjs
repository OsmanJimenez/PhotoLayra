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

const fusa={appId:'dev.osmanjimenez.fusatour',repo:'OsmanJimenez/FusaTour_2.0',productName:'FusaTour',manifestUrl:'https://fusatour.osmanjimenez.dev/updates/manifest.json',schema:1,nativeBuild:2,channel:'sideload',webDir:'dist/fusatour-android/browser',fixtureRoot:'app-root',fixtureMarker:'fusatour-ota-fixture',goodVersion:'0.1.1',badVersion:'0.1.2'};
test('FusaTour fixed repository/domain exception reaches pinned offline cache only',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-fusa-'));
 try{fs.writeFileSync(path.join(d,'ota-product.json'),JSON.stringify(fusa));const r=run(d,{},['--unit']);assert.notEqual(r.status,0);assert.match(r.stderr,/offline unit cache missing/);}
 finally{fs.rmSync(d,{recursive:true,force:true});}
});
test('FusaTour alternate host, repo, product, schema or native code cannot materialize',()=>{
 for(const changes of [{repo:'OsmanJimenez/FusaTour_2.1'},{manifestUrl:'https://osmanjimenez.github.io/FusaTour_2.0/updates/manifest.json'},{manifestUrl:'https://fusatour.osmanjimenez.dev/updates/manifest.json?x=1'},{productName:'FusaTour2'},{schema:2},{nativeBuild:3},{channel:'play'},{webDir:'dist/evil/browser'}]){
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-fusa-invalid-'));
  try{fs.writeFileSync(path.join(d,'ota-product.json'),JSON.stringify({...fusa,...changes}));const r=run(d,{PHOTOLAYRA_OTA_ENABLED:'true'});assert.notEqual(r.status,0);assert(!fs.existsSync(path.join(d,'.ota-runtime')));}
  finally{fs.rmSync(d,{recursive:true,force:true});}
 }
});

test('CI materializes exact FusaTour verifier and signed negative fixture generator', {skip:process.env.GITHUB_ACTIONS!=='true',timeout:120000},()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ota-fusa-verified-'));
 try{
  fs.writeFileSync(path.join(d,'ota-product.json'),JSON.stringify(fusa));
  const r=run(d,{PHOTOLAYRA_OTA_ENABLED:'true'});assert.equal(r.status,0,r.stderr);
  const root=path.join(d,'.ota-runtime/generated'),src=path.join(root,'scripts/prepare-ota-fixtures.mjs');
  const js=fs.readFileSync(src,'utf8');
  assert.match(js,/\['mismatch',mismatch,'0\.1\.3',3\]/);
  assert.match(js,/\['wrong-catalog',wrongCatalogue,'0\.1\.4',4\]/);
  assert.match(js,/\['wrong-icon-pack',wrongIcons,'0\.1\.5',5\]/);
  assert.match(js,/badWeb=new Map\(web\)/);
  const syntax=spawnSync(process.execPath,['--check',src],{encoding:'utf8'});assert.equal(syntax.status,0,syntax.stderr);
  const java=fs.readFileSync(path.join(root,'android/app/src/main/java/dev/osmanjimenez/fusatour/ota/OtaTransport.java'),'utf8');
  assert.match(java,/https:\/\/fusatour\.osmanjimenez\.dev\/updates\/manifest\.json/);
  assert.match(java,/OsmanJimenez\/FusaTour_2\.0\/releases\/download\//);
 }finally{fs.rmSync(d,{recursive:true,force:true});}
});
