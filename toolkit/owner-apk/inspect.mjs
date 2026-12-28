import {execFileSync} from 'node:child_process';
import {createPublicKey} from 'node:crypto';
import {assert,sha} from './contract.mjs';
// Commands run with only PATH/HOME. Signing credentials are provided solely to apksigner sign.
const clean=()=>({PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C',LC_ALL:'C'});
export const run=(cmd,args,extra={})=>execFileSync(cmd,args,{encoding:'utf8',maxBuffer:4*1024*1024,env:{...clean(),...extra},stdio:['ignore','pipe','pipe']});
const ZIP_READ=String.raw`import sys,zipfile,json,hashlib,re,stat
p,mode,needle,fixture=sys.argv[1:]
with zipfile.ZipFile(p) as z:
 names=set();out={};total=0;found=False
 for i in z.infolist():
  n=i.filename
  if n in names or n.startswith('/') or '\\' in n or any(x in ('..','.') for x in n.rstrip('/').split('/')):raise SystemExit('unsafe APK entry')
  names.add(n);total+=i.file_size
  if total>512*1024*1024 or len(names)>20000 or stat.S_ISLNK(i.external_attr>>16):raise SystemExit('APK bound')
  if i.is_dir():continue
  if fixture!='true' and (n.startswith('assets/ota-fixtures/') or n.startswith('assets/ota-test/')):raise SystemExit('fixture artifact forbidden')
  b=z.read(i)
  if fixture!='true' and n.endswith('.html') and re.search(b'(photolayra|markora|ritvena)-ota-fixture',b,re.I):raise SystemExit('fixture marker forbidden')
  if re.fullmatch(r'classes(?:[0-9]+)?\.dex',n) and needle and needle.encode() in b:found=True
  if mode=='payload' and not re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I):out[n]=hashlib.sha256(b).hexdigest()
  if mode=='config' and n in ('assets/capacitor.config.json','assets/capacitor.plugins.json'):
   if len(b)>2*1024*1024:raise SystemExit('config bound')
   out[n]=json.loads(b)
 if mode=='config':out['anchorFound']=found
 print(json.dumps(out,sort_keys=True,separators=(',',':')))`;
export const zipEvidence=(apk,mode,needle='',fixture=false)=>run('python3',['-c',ZIP_READ,apk,mode,needle,String(fixture)]);
export function otaEvidence(apk,p,expected,anchors,fixture=false){
 const z=JSON.parse(zipEvidence(apk,'config',anchors.ec||'',fixture));
 const config=z['assets/capacitor.config.json'],plugins=z['assets/capacitor.plugins.json'];
 assert(config?.appId===p.id&&Array.isArray(plugins),'Invalid native config/registry');
 const s=config.server||{};
 assert(s.url===undefined&&(s.hostname||'localhost')==='localhost'&&(s.androidScheme||'https')==='https'&&s.cleartext!==true,'Native origin mismatch');
 const installed=plugins.some(x=>x.pkg==='@capgo/capacitor-updater');
 const u=config.plugins?.CapacitorUpdater;
 if(!expected.enabled){assert(!installed&&u==null,'Unexpected updater native plugin');return expected}
 assert(installed&&u?.photoLayraLocalOnly===true&&u.autoUpdate==='off'&&u.updateUrl===''&&u.channelUrl===''&&u.statsUrl===''&&u.httpsOnly===true&&u.allowModifyUrl===false&&u.allowModifyAppId===false&&u.allowPreview===false,'Native updater policy mismatch');
 const rsa=createPublicKey(anchors.rsa.replace(/\\n/g,'\n')),nativeRsa=createPublicKey(u.publicKey);
 const der=Buffer.from(anchors.ec,'base64url'),ec=createPublicKey({key:der,type:'spki',format:'der'});
 assert(rsa.asymmetricKeyType==='rsa'&&rsa.asymmetricKeyDetails.modulusLength===2048&&ec.asymmetricKeyType==='ec'&&ec.asymmetricKeyDetails.namedCurve==='prime256v1'&&der.toString('base64url')===anchors.ec&&z.anchorFound,'Invalid OTA public anchors');
 assert(sha(rsa.export({type:'pkcs1',format:'der'}))===expected.rsaPublicSha256&&sha(nativeRsa.export({type:'pkcs1',format:'der'}))===expected.rsaPublicSha256&&sha(der)===expected.manifestPublicSha256,'Actual native anchors mismatch');
 return expected;
}
export function inspectBadging(aapt,apk,p,test=false){
 const output=run(aapt,['dump','badging',apk]);
 const match=output.match(/^package: name='([^']+)'/m);
 assert(match&&match[1]===p.id+(test?'.test':''),'APK package mismatch');
 if(!test){const v=output.match(/^package: name='[^']+' versionCode='([0-9]+)' versionName='([^']+)'/m);assert(v&&Number(v[1])===p.code&&v[2]===p.version,'APK version mismatch');}
 else {const manifest=run(aapt,['dump','xmltree',apk,'AndroidManifest.xml']);assert(/E: instrumentation\b/.test(manifest)&&manifest.includes('"androidx.test.runner.AndroidJUnitRunner"')&&manifest.includes('"'+p.id+'"'),'Wrong instrumentation target/runner');}
}
export function cert(signer,apk){const t=run(signer,['verify','--verbose','--print-certs',apk]);const a=[...t.matchAll(/^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]{64})$/gm)];assert(a.length===1,'Exactly one verified signer required');return a[0][1].toLowerCase()}
