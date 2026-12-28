#!/usr/bin/env bash
set -euo pipefail
[[ "${PUBLISH_APK:-false}" == true ]] || { echo 'Refusing release: explicit publish opt-in required.' >&2; exit 1; }
if [[ "${GITHUB_EVENT_NAME:-}" == workflow_dispatch && "${GITHUB_REF:-}" == refs/heads/main ]]; then trigger='manual-flag'
elif [[ "${GITHUB_EVENT_NAME:-}" == push && "${GITHUB_REF:-}" == refs/heads/build/android ]]; then trigger='build/android'
else echo 'Refusing release: only explicit flag on main or dedicated build/android branch.' >&2; exit 1; fi
repo="${GITHUB_REPOSITORY:?}"; sha="${GITHUB_SHA:?}"
[[ "$repo" == OsmanJimenez/PhotoLayra ]]
[[ "$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)" == "$sha" ]] || { echo 'Main moved; rerun on current commit. No release published.' >&2; exit 1; }
version="$(node -p 'require("./package.json").version')"
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
[[ "${ANDROID_STABLE_BETA_ENABLED:-false}" == true ]] || { echo 'Owner-signed beta disabled.' >&2; exit 1; }
# The protected signing job must have verified the owner certificate and AOSP runtime on these exact bytes.
node scripts/verify-signed-release.mjs
short="${sha:0:12}"; tag="v$version-beta.$short"
# An existing release is immutable by convention; don't overwrite APKs or move tags.
if gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then echo "Release $tag already exists; refusing replacement." >&2; exit 1; fi
mkdir -p release-output
apk="PhotoLayra-$version-debug.apk"
cp release-input/apk/app-debug.apk "release-output/$apk"
cp release-input/web/PhotoLayra-store.zip release-input/web/PhotoLayra-store.zip.sha256 release-input/web/store-manifest.json release-output/
(cd release-output && sha256sum -c PhotoLayra-store.zip.sha256 && sha256sum "$apk" > "$apk.sha256")
export PHOTO_VERSION="$version" PHOTO_TAG="$tag" PHOTO_APK="$apk" PHOTO_COMMIT="$sha"
node --input-type=module <<'JS'
import fs from 'node:fs';import crypto from 'node:crypto';
const {PHOTO_VERSION:version,PHOTO_TAG:tag,PHOTO_APK:apk,PHOTO_COMMIT:commit,GITHUB_REPOSITORY:repo}=process.env;
const dir='release-output/',web=JSON.parse(fs.readFileSync(dir+'store-manifest.json'));if(web.commit!==commit||web.version!==version)throw Error('Web mirror version/commit mismatch');
const owner=JSON.parse(fs.readFileSync('release-input/apk/photolayra-owner-signing.json'));const bytes=fs.readFileSync(dir+apk),root='https://github.com/'+repo+'/releases/download/'+tag+'/';
const manifest={name:'PhotoLayra',version,tag,commit,channel:'beta-debug',applicationId:'dev.osmanjimenez.lumaplexa',versionCode:owner.versionCode,certificateSha256:owner.certificateSha256,signedWith:'owner-managed persistent Android beta certificate; debug build for sideload testing, not Play production; migration from ephemeral debug may require uninstall',apk:{file:apk,url:root+apk,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')},webMirror:{...web,url:root+web.asset}};
fs.writeFileSync(dir+'apk-manifest.json',JSON.stringify(manifest,null,2)+'\n');
JS
cat > release-output/notes.md <<NOTES
PhotoLayra $version — beta debug de prueba del commit $sha.

APK beta debug firmado por el certificado Android persistente del propietario. Verificamos firma, APK exacta y AOSP real antes de publicar. No es una APK de producción Play. La migración desde una beta debug efímera anterior puede requerir desinstalar por firma distinta: guarda y comprueba previamente un respaldo editable de cada proyecto fuera de la aplicación. Las futuras APK del mismo canal requieren el mismo certificado y versionCode creciente; no se promete compatibilidad Play App Signing.

El ZIP de web Store está construido para /apps/lumaplexa/; los metadatos y SHA-256 permiten a Store verificar y fijar esta versión sin mudar IndexedDB. No contiene datos de usuarios.
NOTES
[[ "$(gh api "repos/$repo/git/ref/heads/main" --jq .object.sha)" == "$sha" ]] || { echo 'Main moved after build. No release published.' >&2; exit 1; }
if [[ "$trigger" == 'build/android' ]]; then
  [[ "$(gh api "repos/$repo/git/ref/heads/build/android" --jq .object.sha)" == "$sha" ]] || { echo 'Build branch moved. No release published.' >&2; exit 1; }
fi
gh release create "$tag" --repo "$repo" --target "$sha" --prerelease --latest=false --title "PhotoLayra $version beta ($short)" --notes-file release-output/notes.md release-output/"$apk" release-output/"$apk".sha256 release-output/apk-manifest.json release-output/PhotoLayra-store.zip release-output/PhotoLayra-store.zip.sha256 release-output/store-manifest.json
# Verify real public unauthenticated HTTPS downloads and exact checksums before declaring reusable.
url="https://github.com/$repo/releases/download/$tag"
mkdir -p release-verified
for asset in "$apk" "$apk.sha256" apk-manifest.json PhotoLayra-store.zip PhotoLayra-store.zip.sha256 store-manifest.json; do
  curl --fail --location --silent --show-error --retry 4 --retry-all-errors --max-time 180 "$url/$asset" -o "release-verified/$asset"
  cmp "release-output/$asset" "release-verified/$asset"
done
(cd release-verified && sha256sum -c "$apk.sha256" && sha256sum -c PhotoLayra-store.zip.sha256)
echo "Beta publicada: https://github.com/$repo/releases/tag/$tag" >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
