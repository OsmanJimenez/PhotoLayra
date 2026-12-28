#!/usr/bin/env bash
# Disposable QA credential only, never published or reused as a production trust anchor.
set -euo pipefail
[[ "${GITHUB_EVENT_NAME:-}" == pull_request ]] || { echo 'QA signing fixture restricted to PRs.' >&2; exit 1; }
umask 077
fixture="$(mktemp -d "${RUNNER_TEMP:?}/photolayra-signing-qa.XXXXXXXX")"
trap 'rm -rf -- "$fixture"' EXIT
password='photo-qa-fixture-only'
keytool -genkeypair -keystore "$fixture/fixture.jks" -alias qa-fixture -keyalg RSA -keysize 2048 -validity 1 -dname 'CN=PhotoLayra disposable CI QA' -storepass "$password" -keypass "$password" -noprompt >/dev/null
fingerprint="$(keytool -exportcert -keystore "$fixture/fixture.jks" -alias qa-fixture -storepass "$password" | sha256sum | awk '{print $1}')"
export ANDROID_STABLE_BETA_ENABLED=true
export PHOTOLAYRA_QA_FIXTURE=true
export ANDROID_KEYSTORE_BASE64="$(base64 -w0 "$fixture/fixture.jks")"
export ANDROID_KEYSTORE_PASSWORD="$password" ANDROID_KEY_ALIAS=qa-fixture ANDROID_KEY_PASSWORD="$password" ANDROID_SIGNING_CERT_SHA256="$fingerprint"
apk=android/app/build/outputs/apk/debug/app-debug.apk
old="$("$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs "$apk" | awk -F ': ' '/^Signer #1 certificate SHA-256 digest:/ {print tolower($2)}')"
[[ "$old" != "$fingerprint" ]] || { echo 'Fixture must exercise certificate change.' >&2; exit 1; }
bash scripts/sign-beta.sh
node --input-type=module <<'JS'
import fs from 'node:fs';
import {assertOwnerSignedArtifact} from './scripts/verify-signed-release.mjs';
const dir='android/app/build/outputs/apk/debug/';
const meta=JSON.parse(fs.readFileSync(dir+'photolayra-owner-signing.json','utf8'));
const bytes=fs.readFileSync(dir+'app-debug.apk');
if(meta.channel!=='qa-fixture-not-publishable'||meta.certificateSha256!==process.env.ANDROID_SIGNING_CERT_SHA256)throw Error('QA evidence not marked nonpublishable');
let rejected=false;
try{assertOwnerSignedArtifact(meta,bytes,{version:meta.version,versionCode:meta.versionCode,commit:meta.commit,fingerprint:process.env.ANDROID_SIGNING_CERT_SHA256});}catch{rejected=true;}
if(!rejected)throw Error('Publication verifier accepted QA fixture');
console.log('Exact APK and APK instrumentation re-signed with disposable QA certificate; publication rejection verified.');
JS
# AOSP runs on the exact two re-signed QA APKs. The workflow does not upload either APK from PRs.
rm -f -- android/app/build/outputs/apk/debug/photolayra-owner-signing.json
unset ANDROID_KEYSTORE_BASE64 ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_ALIAS ANDROID_KEY_PASSWORD ANDROID_SIGNING_CERT_SHA256 PHOTOLAYRA_QA_FIXTURE ANDROID_STABLE_BETA_ENABLED
