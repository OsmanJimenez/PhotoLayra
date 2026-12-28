#!/usr/bin/env bash
# Sign the exact assembled APK and test APK before the AOSP smoke. No key is created here.
# QA fixture mode is deliberately non-publishable, allowed only in PR event.
set -euo pipefail
umask 077
if [[ "${PHOTOLAYRA_QA_FIXTURE:-false}" == true ]]; then
  [[ "${GITHUB_EVENT_NAME:-}" == pull_request ]] || { echo 'QA fixture only allowed on pull_request.' >&2; exit 1; }
fi
[[ "${ANDROID_STABLE_BETA_ENABLED:-false}" == true ]] || { echo "Owner-signed beta explicitly disabled; configure ANDROID_STABLE_BETA_ENABLED only after signing setup and migration warning." >&2; exit 1; }
: "${ANDROID_KEYSTORE_BASE64:?Configure owner-managed ANDROID_KEYSTORE_BASE64 repository secret}"
: "${ANDROID_KEYSTORE_PASSWORD:?Configure ANDROID_KEYSTORE_PASSWORD repository secret}"
: "${ANDROID_KEY_ALIAS:?Configure ANDROID_KEY_ALIAS repository secret}"
: "${ANDROID_KEY_PASSWORD:?Configure ANDROID_KEY_PASSWORD repository secret}"
: "${ANDROID_SIGNING_CERT_SHA256:?Configure public expected certificate fingerprint repository variable}"
: "${RUNNER_TEMP:?}"
: "${ANDROID_HOME:?}"
expected="$(printf '%s' "$ANDROID_SIGNING_CERT_SHA256" | tr -d ':' | tr '[:upper:]' '[:lower:]')"
[[ "$expected" =~ ^[a-f0-9]{64}$ ]] || { echo 'Invalid expected Android certificate SHA-256' >&2; exit 1; }
apk=android/app/build/outputs/apk/debug/app-debug.apk
testapk=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
signer="$ANDROID_HOME/build-tools/36.0.0/apksigner"
[[ -f "$apk" && -f "$testapk" && -x "$signer" ]] || { echo 'Assembled APK/test APK or apksigner missing' >&2; exit 1; }
scratch="$(mktemp -d "$RUNNER_TEMP/photolayra-sign.XXXXXXXX")"
cleanup(){ rm -rf -- "$scratch"; }
trap cleanup EXIT
# Don't place any Base64 keystore or private key in the checkout or report.
printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$scratch/owner.jks"
unset ANDROID_KEYSTORE_BASE64
[[ -s "$scratch/owner.jks" ]] || { echo 'Missing keystore bytes' >&2; exit 1; }
sign_exact(){
 local source="$1" output="$2" fingerprint certs
 "$signer" sign --ks "$scratch/owner.jks" --ks-key-alias "$ANDROID_KEY_ALIAS" \
    --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
    --in "$source" --out "$output"
 certs="$("$signer" verify --verbose --print-certs "$output")"
 [[ "$(printf "%s\n" "$certs" | grep -c "^Signer #[0-9][0-9]* certificate SHA-256 digest:")" == 1 ]] || { echo "Expected exactly one APK signer" >&2; exit 1; }
 fingerprint="$(printf "%s\n" "$certs" | awk -F ': ' '/^Signer #1 certificate SHA-256 digest:/ {print tolower($2)}')"
 [[ "$fingerprint" == "$expected" ]] || { echo 'APK signing certificate mismatch: refusing release' >&2; exit 1; }
 # No changes to application/resources/dex content are allowed while replacing signatures.
 python3 - "$source" "$output" <<'PY'
import sys,zipfile,hashlib,re
def payload(path):
 with zipfile.ZipFile(path) as z:
  files={}
  for name in z.namelist():
   if name.endswith('/') or re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',name,re.I):continue
   if name in files: raise SystemExit('Duplicate APK path')
   files[name]=hashlib.sha256(z.read(name)).hexdigest()
 return files
if payload(sys.argv[1])!=payload(sys.argv[2]):raise SystemExit('APK payload changed during signing')
PY
}
sign_exact "$apk" "$scratch/app-beta.apk"
sign_exact "$testapk" "$scratch/app-beta-androidTest.apk"
# Both APKs require the same owner certificate for instrumentation.
# Replace only after BOTH validated. Test APK is never published.
mv -f -- "$scratch/app-beta.apk" "$apk"
mv -f -- "$scratch/app-beta-androidTest.apk" "$testapk"
export OWNER_SIGNING_FINGERPRINT="$expected"
node --input-type=module <<'JS'
import fs from 'node:fs';
import crypto from 'node:crypto';
import {inspectOtaApk} from './scripts/ota-apk-evidence.mjs';
const apk='android/app/build/outputs/apk/debug/app-debug.apk';
const bytes=fs.readFileSync(apk);
const version=JSON.parse(fs.readFileSync('package.json','utf8')).version;
const buildGradle=fs.readFileSync('android/app/build.gradle','utf8');
const versionCode=Number(buildGradle.match(/^\s*versionCode\s+(\d+)/m)?.[1]);
if (!Number.isSafeInteger(versionCode)||versionCode<5) throw Error('Stable beta must have native versionCode >=5');
const webLiveUpdate=inspectOtaApk(apk);
const manifest={webLiveUpdate,applicationId:'dev.osmanjimenez.lumaplexa',version,versionCode,channel:process.env.PHOTOLAYRA_QA_FIXTURE==='true'?'qa-fixture-not-publishable':'beta-owner-signed-debug',commit:process.env.GITHUB_SHA,certificateSha256:process.env.OWNER_SIGNING_FINGERPRINT,bytes:bytes.length,apkSha256:crypto.createHash('sha256').update(bytes).digest('hex')};
if(!/^[a-f0-9]{40}$/.test(manifest.commit??''))throw Error('Missing exact commit');
fs.writeFileSync('android/app/build/outputs/apk/debug/photolayra-owner-signing.json',JSON.stringify(manifest,null,2)+'\n',{mode:0o600});
console.log('Owner certificate SHA-256:',manifest.certificateSha256,'APK SHA-256:',manifest.apkSha256,'native versionCode:',versionCode);
JS
unset ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD ANDROID_KEY_ALIAS
