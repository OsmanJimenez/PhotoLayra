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
# The next native binary requires owner-managed persistent signing and verified editable backup migration.
# Never publish another ephemeral APK by accident. Replace this guard only with the verified stable release process.
[[ "$version" == 1.3.0 ]] || { echo "Refusing public beta: stable Android signing and backup migration must be configured for $version." >&2; exit 1; }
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
const bytes=fs.readFileSync(dir+apk),root='https://github.com/'+repo+'/releases/download/'+tag+'/';
const manifest={name:'PhotoLayra',version,tag,commit,channel:'beta-debug',applicationId:'dev.osmanjimenez.lumaplexa',signedWith:'ephemeral Android debug key; not production-signed; update from another CI debug build may require uninstall',apk:{file:apk,url:root+apk,bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')},webMirror:{...web,url:root+web.asset}};
fs.writeFileSync(dir+'apk-manifest.json',JSON.stringify(manifest,null,2)+'\n');
JS
cat > release-output/notes.md <<NOTES
PhotoLayra $version — beta debug de prueba del commit $sha.

APK firmado por la clave debug efímera del runner, no de producción. Android puede exigir desinstalar una beta anterior firmada con otra clave; exporta el respaldo de tus proyectos antes. No publicado en Google Play.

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
