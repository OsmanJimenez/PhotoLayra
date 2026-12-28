/** Materialize only reviewed OTA source from immutable upstream. No dependencies. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const COMMIT='f30005f2372175a83c423879577baba595af85ed';
const RAW='https://raw.githubusercontent.com/OsmanJimenez/PhotoLayra/'+COMMIT+'/';
const PINS={
  "android/app/src/main/java/dev/osmanjimenez/lumaplexa/ota/OtaManifestVerifier.java": {
    "sha256": "7de3861a286b11b9d7e2944d0ce397f3e74c9ad0b5e4984c29656dd349d933a7",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        2
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download/",
        "releaseRoot",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        1
      ],
      [
        "DATA_SCHEMA = 2",
        "schemaConstant",
        1
      ]
    ]
  },
  "android/app/src/main/java/dev/osmanjimenez/lumaplexa/ota/OtaRevisionLedger.java": {
    "sha256": "d3e2fb31ca0a062aebbd2be9787459be5606ec1890151fcec5dcf61ee14ed685",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        1
      ]
    ]
  },
  "android/app/src/main/java/dev/osmanjimenez/lumaplexa/ota/OtaTransport.java": {
    "sha256": "16a34d523ac331c2c63e00e45e92443e62362bc71d0cc9fe7c221ec9be522b03",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        1
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download/",
        "releaseRoot",
        1
      ],
      [
        "https://osmanjimenez.github.io/PhotoLayra/updates/manifest.json",
        "manifestUrl",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        1
      ],
      [
        "photolayra-r",
        "stageFilePrefix",
        1
      ],
      [
        "User-Agent: PhotoLayra-OTA/1",
        "userAgent",
        1
      ]
    ]
  },
  "android/app/src/ota/java/dev/osmanjimenez/lumaplexa/ota/PhotoLayraOtaPlugin.java": {
    "sha256": "900f2a86e40d96ac3e052086ec0e2467fe89dbdd52feec929343eebb90a1ebc5",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        2
      ],
      [
        "photolayra-r",
        "stageFilePrefix",
        1
      ],
      [
        "photolayra-ota-stage",
        "stageDir",
        1
      ],
      [
        "photolayra_ota_ledger_v1",
        "ledgerName",
        1
      ]
    ]
  },
  "android/app/src/test/java/dev/osmanjimenez/lumaplexa/ota/OtaManifestVerifierTest.java": {
    "sha256": "2a9fa22b279ca3cbf6fa984f1e9ba9581f0e1a9804453a59640d06cf1a1b4d31",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        1
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download/",
        "releaseRoot",
        1
      ],
      [
        "PhotoLayra/releases",
        "repoNameReleases",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        2
      ],
      [
        "p.put(\"dataSchema\",\"2\")",
        "testSchema",
        1
      ],
      [
        "rejects(\"dataSchema\",\"3\")",
        "testWrongSchema",
        1
      ]
    ]
  },
  "android/app/src/test/java/dev/osmanjimenez/lumaplexa/ota/OtaRevisionLedgerTest.java": {
    "sha256": "2fcd1cd615d8853fbf0f3903c3c16ff26d8d2a0d080e79a68062c5dffb25a57b",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        1
      ]
    ]
  },
  "android/app/src/test/java/dev/osmanjimenez/lumaplexa/ota/OtaTransportTest.java": {
    "sha256": "1c7ff460654b93f8da200e6fa2ce2b9957182a0c88e9a69abc63a1b83e07b48b",
    "rules": [
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        2
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download/",
        "releaseRoot",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        1
      ],
      [
        "\\\"dataSchema\\\":2",
        "testEscapedSchema",
        1
      ]
    ]
  },
  "scripts/PhotoLayraLocalPolicy.java": {
    "sha256": "0eea33e5aa7ccaad92a4de3c4d1531f6ac0d2f937ff754eec032e9d1f39369b3",
    "rules": []
  },
  "scripts/harden-capgo-download.mjs": {
    "sha256": "c05b13e354447d9b36b14e777e60ccd324e003a487ad7b94fe7ed6d19d862bb1",
    "rules": []
  },
  "scripts/patch-capgo-local.mjs": {
    "sha256": "0a582e3f9d8b2cf1bbc92df68136ff620176f4929282d04088a81e1231251f0a",
    "rules": []
  },
  "scripts/prepare-ota-fixtures.mjs": {
    "sha256": "006f4d0d2702ead55aa4c1ae75693e5d5c6f75ca003bf9c2598f3c2010884646",
    "rules": [
      [
        "path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')",
        "generatedRoot",
        1
      ],
      [
        "dist/lumaplexa/browser",
        "webDir",
        1
      ],
      [
        "const NATIVE = 5;",
        "fixtureNative",
        1
      ],
      [
        "dev.osmanjimenez.lumaplexa",
        "appId",
        1
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download",
        "releaseBase",
        1
      ],
      [
        "dataSchema:2",
        "fixtureSchema",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        1
      ],
      [
        "<lm-root>",
        "fixtureRoot",
        1
      ],
      [
        "photolayra-ota-fixture",
        "fixtureMarker",
        2
      ],
      [
        "actual root-base PhotoLayra app",
        "fixtureAppLabel",
        1
      ],
      [
        "'1.4.1',1",
        "goodVersion",
        1
      ],
      [
        "'1.4.2',2",
        "badVersion",
        1
      ]
    ]
  },
  "scripts/test-capgo-hardening.sh": {
    "sha256": "233a149383d8b401969ccb87329d5def3e336e7943d37554ac0571c2a4653e32",
    "rules": []
  },
  "scripts/test-capgo-local-policy.sh": {
    "sha256": "9983aa37b32eb9d243643fef8eb104e12ecbabf981b57c859ac51e6b884186dd",
    "rules": []
  },
  "tests/PolicyFixture.java": {
    "sha256": "795ce8f1eb302e8c0a45ab02a02ea763a680a7d6450e6a96edf6576f524dac9e",
    "rules": []
  },
  "tests/make-policy-fixtures.py": {
    "sha256": "593fc2357df065540caaf86ebe6d60dabb0c4fe71c0a5b0de5dee3747cfe6e3b",
    "rules": []
  },
  "tests/ota-fixture-build.test.ts": {
    "sha256": "ffd6a20e6f846aee2af9b73485d3e20fe6b078019ce27b2948770c8da5c6b331",
    "rules": [
      [
        "assert.equal(m.nativeMin,5);assert.equal(m.nativeMax,5);",
        "fixtureBuildTests",
        1
      ],
      [
        "https://github.com/OsmanJimenez/PhotoLayra/releases/download/",
        "releaseRoot",
        1
      ],
      [
        "PhotoLayra-ota-",
        "filePrefix",
        1
      ]
    ]
  }
};
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const exact=(s,a,b,n)=>{if(s.split(a).length-1!==n)throw Error('source anchor drift: '+a);return s.split(a).join(b);};
function config(c){
 const keys=['appId','repo','productName','manifestUrl','schema','nativeBuild','channel','webDir','fixtureRoot','fixtureMarker','goodVersion','badVersion'];
 if(!c||Object.keys(c).sort().join(',')!==keys.sort().join(','))throw Error('unexpected native OTA config keys');
 // Only the reviewed FusaTour repository and its fixed HTTPS custom domain are
 // exceptions to the original owner/slug rule. No arbitrary repo punctuation or host.
 const fusa=c.repo==='OsmanJimenez/FusaTour_2.0';
 const repo=/^OsmanJimenez\/([A-Z][A-Za-z0-9]{1,40})$/.exec(c.repo);
 if(fusa){
  if(c.productName!=='FusaTour'||c.appId!=='dev.osmanjimenez.fusatour'||c.webDir!=='dist/fusatour-android/browser'||c.fixtureRoot!=='app-root'||c.schema!==1||c.nativeBuild!==2||c.goodVersion!=='0.1.1'||c.badVersion!=='0.1.2')throw Error('invalid FusaTour native product contract');
 }else if(!repo||repo[1]!==c.productName||c.appId!=='dev.osmanjimenez.'+c.productName.toLowerCase()&&!(c.productName==='PhotoLayra'&&c.appId==='dev.osmanjimenez.lumaplexa'))throw Error('invalid product identity');
 const fixedManifest=fusa?'https://fusatour.osmanjimenez.dev/updates/manifest.json':'https://osmanjimenez.github.io/'+repo[1]+'/updates/manifest.json';
 if(c.manifestUrl!==fixedManifest||c.channel!=='sideload')throw Error('invalid manifest/channel');
 if(!Number.isSafeInteger(c.schema)||c.schema<1||c.schema>2147483646||!Number.isSafeInteger(c.nativeBuild)||c.nativeBuild<1||c.nativeBuild>2147483647)throw Error('invalid schema/native');
 if(!/^dist\/[a-z0-9-]+\/browser$/.test(c.webDir)||!/^([a-z][a-z0-9]*-[a-z][a-z0-9-]*)$/.test(c.fixtureRoot)||c.fixtureMarker!==c.productName.toLowerCase()+'-ota-fixture')throw Error('invalid fixture path/marker');
 for(const v of [c.goodVersion,c.badVersion])if(!/^(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})\.(0|[1-9][0-9]{0,8})$/.test(v))throw Error('invalid fixture version');
 return c;
}
const root=process.cwd();
const mode=process.argv[2]??'';
if(!['','--unit'].includes(mode)||process.argv.length>3)throw Error('usage: node materialize-ota-runtime.mjs [--unit]');
const enabled=process.env.PHOTOLAYRA_OTA_ENABLED==='true'||process.env.PHOTOLAYRA_OTA_FIXTURE==='true';
if(!enabled&&mode!=='--unit'){console.log('OTA disabled; no runtime materialized or downloaded');process.exit(0);}
const c=config(JSON.parse(fs.readFileSync(path.join(root,'ota-product.json'),'utf8')));
const slug=c.productName.toLowerCase(),releaseBase='https://github.com/'+c.repo+'/releases/download';
const values={
 appId:c.appId,releaseRoot:releaseBase+'/',releaseBase,manifestUrl:c.manifestUrl,repoNameReleases:c.repo.split('/')[1]+'/releases',
 filePrefix:c.productName+'-ota-',stageFilePrefix:slug+'-r',stageDir:slug+'-ota-stage',ledgerName:slug+'_ota_ledger_v1',
 userAgent:'User-Agent: '+c.productName+'-OTA/1',schemaConstant:'DATA_SCHEMA = '+c.schema,testSchema:'p.put("dataSchema","'+c.schema+'")',
 testWrongSchema:'rejects("dataSchema","'+(c.schema+1)+'")',testEscapedSchema:'\\"dataSchema\\":'+c.schema,
 generatedRoot:"path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')",webDir:c.webDir,
 fixtureNative:'const NATIVE = '+c.nativeBuild+';',fixtureSchema:'dataSchema:'+c.schema,fixtureRoot:'<'+c.fixtureRoot+'>',
 fixtureMarker:c.fixtureMarker,fixtureAppLabel:'actual root-base '+c.productName+' app',goodVersion:"'"+c.goodVersion+"',1",badVersion:"'"+c.badVersion+"',2",
 fixtureBuildTests:'assert.equal(m.nativeMin,'+c.nativeBuild+');assert.equal(m.nativeMax,'+c.nativeBuild+');'
};
const base=path.join(root,'.ota-runtime'),cache=path.join(base,'cache',COMMIT),dest=path.join(base,'generated');
for(const d of [base,cache,path.dirname(cache),dest])if(fs.existsSync(d)&&fs.lstatSync(d).isSymbolicLink())throw Error('OTA path symlink');
fs.mkdirSync(cache,{recursive:true,mode:0o700});
const checked=[];
for(const [name,pin] of Object.entries(PINS)){
 const cached=path.join(cache,pin.sha256);
 let b;
 if(fs.existsSync(cached)){
  if(!fs.lstatSync(cached).isFile())throw Error('invalid cache entry '+name);
  b=fs.readFileSync(cached);
 }else{
  if(mode==='--unit'&&!enabled)throw Error('offline unit cache missing '+name);
  const r=await fetch(RAW+name,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{'Accept-Encoding':'identity'}});
  if(!r.ok)throw Error('OTA source unavailable '+name);
  const chunks=[];let total=0;
  for await(const chunk of r.body){total+=chunk.length;if(total>256*1024)throw Error('OTA source too large');chunks.push(chunk);}
  b=Buffer.concat(chunks);
  if(sha(b)!==pin.sha256)throw Error('OTA source hash drift '+name);
  fs.writeFileSync(cached,b,{flag:'wx',mode:0o600});
 }
 if(sha(b)!==pin.sha256)throw Error('OTA cache hash drift '+name);
 let s=b.toString('utf8');
 const placeholders=[];
 for(const [from,key,n] of pin.rules){
  const placeholder='@@OTA_TOOLKIT_ANCHOR_'+placeholders.length+'@@';
  if(s.includes(placeholder))throw Error('unexpected OTA placeholder');
  s=exact(s,from,placeholder,n);placeholders.push([placeholder,values[key],n]);
 }
 for(const [placeholder,value,n] of placeholders)s=exact(s,placeholder,value,n);
 // FusaTour's native pack gate authenticates metadata and rendered catalogue
 // references before extraction, so even the deliberate no-ready rollback ZIP
 // must retain the exact pack contract. Two validly signed negative fixtures
 // prove failure is the product compatibility gate, not the signature gate.
 if(c.repo==='OsmanJimenez/FusaTour_2.0'&&name==='scripts/prepare-ota-fixtures.mjs'){
  const originalBad='  const bad= zipWeb(new Map([[\'index.html\',Buffer.from(\'<!doctype html><html><head><meta charset="utf-8"><meta name="fusatour-ota-fixture" content="bad"><title>QA rollback fixture</title></head><body>QA rollback fixture: no app ready.</body></html>\')]]));';
  const replacementBad=`  const badWeb=new Map(web);
  badWeb.set('index.html',Buffer.from('<!doctype html><html><head><meta charset="utf-8"><meta name="fusatour-ota-fixture" content="bad"><title>QA rollback fixture</title></head><body>QA rollback fixture: no app ready.</body></html>'));
  const bad=zipWeb(badWeb);
  const pack=JSON.parse(web.get('fusa-native-pack.json').toString('utf8'));
  if(pack.schema!==1||!/^[a-f0-9]{64}$/.test(pack.packVersion)||!/^[a-f0-9]{64}$/.test(pack.iconPackVersion))throw Error('FusaTour fixture missing native media/icon pack identity');
  const mismatchWeb=new Map(web);
  mismatchWeb.set('fusa-native-pack.json',Buffer.from(JSON.stringify({schema:1,packVersion:pack.packVersion==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64),iconPackVersion:pack.iconPackVersion})+'\\n'));
  const mismatch=zipWeb(mismatchWeb);
  const wrongIconWeb=new Map(web);
  wrongIconWeb.set('fusa-native-pack.json',Buffer.from(JSON.stringify({schema:1,packVersion:pack.packVersion,iconPackVersion:pack.iconPackVersion==='0'.repeat(64)?'1'.repeat(64):'0'.repeat(64)})+'\\n'));
  const wrongIcons=zipWeb(wrongIconWeb);
  const wrongRefWeb=new Map(web),destinations=JSON.parse(web.get('data/fusatour/destinations.json').toString('utf8'));
  if(!destinations.length)throw Error('FusaTour fixture empty catalogue');
  destinations[0].coverImage='ota-invalid-native-media-file.webp';
  wrongRefWeb.set('data/fusatour/destinations.json',Buffer.from(JSON.stringify(destinations)));
  const wrongCatalogue=zipWeb(wrongRefWeb);`;
  s=exact(s,originalBad,replacementBad,1);
  s=exact(s,"[['good',good,'0.1.1',1],['bad',bad,'0.1.2',2]]","[['good',good,'0.1.1',1],['bad',bad,'0.1.2',2],['mismatch',mismatch,'0.1.3',3],['wrong-catalog',wrongCatalogue,'0.1.4',4],['wrong-icon-pack',wrongIcons,'0.1.5',5]]",1);
 }
 // Replace all original repo URLs BEFORE generic suffix rules; exact counted anchors
 // above intentionally do not touch the Capgo patch/policy class or hash contexts.
 const output=name.replace('dev/osmanjimenez/lumaplexa',c.appId.replaceAll('.','/'));
 checked.push({output,s,sha256:sha(s)});
}
const tmp=fs.mkdtempSync(path.join(base,'generated-'));
try{
 for(const {output,s} of checked){const p=path.join(tmp,output);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,s,{flag:'wx'});}
 fs.writeFileSync(path.join(tmp,'provenance.json'),JSON.stringify({commit:COMMIT,product:c,files:checked.map(({output,sha256})=>({output,sha256}))},null,2)+'\n');
 if(fs.existsSync(dest))fs.rmSync(dest,{recursive:true,force:true});
 fs.renameSync(tmp,dest);
}catch(e){fs.rmSync(tmp,{recursive:true,force:true});throw e;}
 console.log('OTA runtime materialized from '+COMMIT+' ('+checked.length+' verified files)');
