/**
 * CI ONLY. Disposable signed/encrypted web fixtures for Android instrumentation.
 * Capgo CLI V4-compatible wire crypto: 16-byte AES-CBC/PKCS#7 session key +
 * IV; private RSA-2048 PKCS#1 v1.5 transform of session key and concatenated
 * SHA256(plain ZIP) || SHA256(encrypted ZIP). Independently ECDSA-sign exact
 * manifest payload bytes (P-256 / SHA-256 DER).
 * Private keys are generated in process memory and are never written/exported.
 * Source format: Cap-go/capgo cli/src/api/crypto.ts + cli/src/bundle/encrypt.ts
 * at e41171169808f68301064b925f9b2e2412ded623, and Capgo 9.1.9
 * CryptoCipher.decryptBundleChecksum / prepareDecryptionKey.
 */
import { generateKeyPairSync, randomBytes, createCipheriv, createHash, constants, privateEncrypt, publicDecrypt, createDecipheriv, verify, sign } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE_OUT = path.join(ROOT, 'android/app/build/generated/ota-fixtures/androidTestAssets/ota-fixtures');
const WEB_ROOT = path.join(ROOT, 'dist/lumaplexa/browser');
const MAX_ZIP = 10 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const MAX_FILES = 512;
// Production publisher remains pinned to its previously reviewed native code.
const NATIVE = 5;
// Actual PR-only instrumentation targets the newly built 1.5.0 APK.
const FIXTURE_NATIVE = 6;
const APP_ID = 'dev.osmanjimenez.lumaplexa';
const RELEASE = 'https://github.com/OsmanJimenez/PhotoLayra/releases/download';

const hash = bytes => createHash('sha256').update(bytes).digest();
function webName(name) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(name) || name.split('/').some(x=>x==='.'||x==='..'||!x)) {
    throw new Error('Invalid fixture web asset path');
  }
  if (!/\.(?:html|js|mjs|css|json|webmanifest|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|txt|map)$/.test(name)) {
    throw new Error('Unexpected fixture web asset extension: '+name);
  }
}
function readWeb(dir, {fixture=true}={}) {
  const out = new Map();
  const visit = (current, prefix='') => {
    for (const item of fs.readdirSync(current,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      if (item.isSymbolicLink()) throw new Error('No symlink in fixture web root');
      const name = prefix+item.name, target = path.join(current,item.name);
      if (!fixture && name==='updates/manifest.json') continue;
      if (item.isDirectory()) visit(target,name+'/');
      else {
        if (!item.isFile()) throw new Error('Invalid filesystem entry');
        webName(name);
        const stat = fs.statSync(target);
        if (stat.size > MAX_TOTAL || out.size >= MAX_FILES) throw new Error('Fixture web root too large');
        out.set(name,fs.readFileSync(target));
      }
    }
  };
  visit(dir);
  const index = out.get('index.html');
  if (!index) throw new Error('Actual Angular fixture index missing');
  const html = index.toString('utf8');
  if (!/<base\b[^>]*href=["']\/["']/i.test(html) || !/<lm-root>/i.test(html) || !/<\/head>/i.test(html)) {
    throw new Error('Fixture good bundle must be actual root-base PhotoLayra app');
  }
  if (/photolayra-ota-fixture/i.test(html)) throw new Error('Fixture marker in input web root');
  if (fixture) out.set('index.html',Buffer.from(html.replace(/<\/head>/i,'<meta name="photolayra-ota-fixture" content="good"></head>'),'utf8'));
  return out;
}
function zipWeb(files) {
  if (files.size < 1 || files.size > MAX_FILES || !files.has('index.html')) throw new Error('Fixture ZIP limits');
  const local = [], central = [];
  let offset=0,total=0;
  // Standard ZIP32, regular files only, fixed DOS timestamp and raw DEFLATE.
  for (const [filename, raw] of files) {
    webName(filename);
    const name = Buffer.from(filename,'utf8');
    total+=raw.length;
    if (total > MAX_TOTAL || name.length > 255) throw new Error('Fixture ZIP expansion bound');
    const data = deflateRawSync(raw,{level:9});
    const crc = crc32(raw);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0);
    h.writeUInt16LE(20,4); h.writeUInt16LE(0,6); h.writeUInt16LE(8,8);
    h.writeUInt16LE(0,10); h.writeUInt16LE(33,12);
    h.writeUInt32LE(crc,14); h.writeUInt32LE(data.length,18); h.writeUInt32LE(raw.length,22);
    h.writeUInt16LE(name.length,26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50,0); c.writeUInt16LE(0x0314,4); c.writeUInt16LE(20,6);
    c.writeUInt16LE(0,8); c.writeUInt16LE(8,10); c.writeUInt16LE(0,12); c.writeUInt16LE(33,14);
    c.writeUInt32LE(crc,16); c.writeUInt32LE(data.length,20); c.writeUInt32LE(raw.length,24);
    c.writeUInt16LE(name.length,28); c.writeUInt32LE((0o100644<<16)>>>0,38); c.writeUInt32LE(offset,42);
    local.push(h,name,data); central.push(c,name); offset+=h.length+name.length+data.length;
  }
  const centralBuffer=Buffer.concat(central), end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);
  end.writeUInt16LE(files.size,8); end.writeUInt16LE(files.size,10);
  end.writeUInt32LE(centralBuffer.length,12); end.writeUInt32LE(offset,16);
  const zip = Buffer.concat([...local,centralBuffer,end]);
  if (zip.length+16>MAX_ZIP) throw new Error('Fixture compressed size too large');
  return zip;
}
function bundleFixture(zip, version, revision, commit, rsa, ec, now, validitySeconds=86400, nativeBuild=NATIVE) {
  if (nativeBuild!==NATIVE && nativeBuild!==FIXTURE_NATIVE) throw Error("Unreviewed native OTA target");
  const session=randomBytes(16), iv=randomBytes(16);
  const cipher=createCipheriv('aes-128-cbc',session,iv);
  const bytes=Buffer.concat([cipher.update(zip),cipher.final()]);
  const plainSha=hash(zip), encryptedSha=hash(bytes);
  const rsaPrivateTransform = data => privateEncrypt({key:rsa.privateKey,padding:constants.RSA_PKCS1_PADDING},data);
  const checksumV4=rsaPrivateTransform(Buffer.concat([plainSha,encryptedSha])).toString('hex');
  const sessionKey=iv.toString('base64')+':'+rsaPrivateTransform(session).toString('base64');
  const tag='ota-v'+version+'-r'+revision+'-'+commit.slice(0,12);
  const payload=Buffer.from(JSON.stringify({
    protocol:1, applicationId:APP_ID, channel:'sideload', dataSchema:2, revision,
    version, commit, nativeMin:nativeBuild, nativeMax:nativeBuild,
    issuedAt:now-10, expiresAt:now-10+validitySeconds, bytes:bytes.length,
    sha256:encryptedSha.toString('hex'), plainSha256:plainSha.toString('hex'), checksumV4,
    sessionKey, url:RELEASE+'/'+tag+'/PhotoLayra-ota-'+version+'-r'+revision+'.zip.enc',
  }),'utf8');
  const signature=sign('sha256',payload,{key:ec.privateKey,dsaEncoding:'der'});
  // Independently invert every crypto layer against public anchors before
  // placing only encrypted web ZIP and signed manifest into instrumentation.
  const parts=sessionKey.split(':');
  const publicTransform = data => publicDecrypt({key:rsa.publicKey,padding:constants.RSA_PKCS1_PADDING},data);
  const recoveredSession=publicTransform(Buffer.from(parts[1],'base64'));
  const decipher=createDecipheriv('aes-128-cbc',recoveredSession,Buffer.from(parts[0],'base64'));
  const recovered=Buffer.concat([decipher.update(bytes),decipher.final()]);
  if (!recovered.equals(zip) || !publicTransform(Buffer.from(checksumV4,'hex')).equals(Buffer.concat([plainSha,encryptedSha])) ||
      !verify('sha256',payload,ec.publicKey,signature)) throw new Error('Fixture crypto round-trip failed');
  session.fill(0); recoveredSession.fill(0);
  return { bytes, envelope:JSON.stringify({payload:payload.toString('base64url'),signature:signature.toString('base64url')}) };
}
function generate() {
  if (process.env.GITHUB_ACTIONS!=='true' || process.env.GITHUB_EVENT_NAME!=='pull_request' ||
      !process.env.GITHUB_ENV || !/^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA ?? '')) {
    throw new Error('OTA fixture generator is restricted to CI pull_request instrumentation');
  }
  const web=readWeb(WEB_ROOT);
  const good= zipWeb(web);
  // Deliberately local HTML only, no JS readiness or remote source. It is valid,
  // authenticated OTA content but must time out and roll back via Capgo.
  const bad= zipWeb(new Map([['index.html',Buffer.from('<!doctype html><html><head><meta charset="utf-8"><meta name="photolayra-ota-fixture" content="bad"><title>QA rollback fixture</title></head><body>QA rollback fixture: no app ready.</body></html>')]]));
  const rsa=generateKeyPairSync('rsa',{modulusLength:2048,publicExponent:65537});
  const ec=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
  const now=Math.floor(Date.now()/1000);
  fs.mkdirSync(FIXTURE_OUT,{recursive:true,mode:0o700});
  for (const [name,zip,version,revision] of [['good',good,'1.5.1',1],['bad',bad,'1.5.2',2]]) {
    const fixture=bundleFixture(zip,version,revision,process.env.GITHUB_SHA,rsa,ec,now,86400,FIXTURE_NATIVE);
    fs.writeFileSync(path.join(FIXTURE_OUT,name+'-manifest.json'),fixture.envelope,{mode:0o600});
    fs.writeFileSync(path.join(FIXTURE_OUT,name+'.zip.enc'),fixture.bytes,{mode:0o600});
  }
  const rsaPublic=rsa.publicKey.export({type:'pkcs1',format:'pem'}).trim().replace(/\n/g,'\\n');
  const ecPublic=ec.publicKey.export({type:'spki',format:'der'}).toString('base64url');
  // GITHUB_ENV carries PUBLIC anchors only, never private material. These can
  // activate only disposable CI test builds, not owner-signed publication.
  fs.appendFileSync(process.env.GITHUB_ENV,[
    'PHOTOLAYRA_OTA_ENABLED=true','PHOTOLAYRA_OTA_FIXTURE=true','PHOTOLAYRA_OTA_CHANNEL=sideload',
    'PHOTOLAYRA_OTA_RSA_PUBLIC_KEY='+rsaPublic,'PHOTOLAYRA_OTA_MANIFEST_PUBLIC_KEY='+ecPublic,'',
  ].join('\n'));
  console.log('OTA fixtures generated for androidTest only: authenticated good app and intentional rollback page');
}
if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) generate();
export { zipWeb, bundleFixture, readWeb };
