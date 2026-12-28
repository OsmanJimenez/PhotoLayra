#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
tarball="${1:-$temp/capgo.tgz}"
if [[ $# -eq 0 ]]; then
  curl --fail --location --retry 2 --max-time 60 \
    https://registry.npmjs.org/@capgo/capacitor-updater/-/capacitor-updater-9.1.9.tgz -o "$tarball"
fi
echo "d733e50c834ece06bb79faa999e02209e0c7502bc6364911e0e05fdac0588bf4  $tarball" | sha256sum -c -
tar -xzf "$tarball" -C "$temp"
CAPGO_PACKAGE_ROOT="$temp/package" node "$here/patch-capgo-local.mjs"
CAPGO_PACKAGE_ROOT="$temp/package" node "$here/patch-capgo-local.mjs"
policy="$temp/package/android/src/main/java/ee/forgr/capacitor_updater/PhotoLayraLocalPolicy.java"
mkdir -p "$temp/classes" "$temp/fixtures"
python3 "$here/../tests/make-policy-fixtures.py" "$temp/fixtures"
"${JAVA_HOME:+$JAVA_HOME/bin/}javac" --release 8 -d "$temp/classes" "$policy" "$here/../tests/PolicyFixture.java"
"${JAVA_HOME:+$JAVA_HOME/bin/}java" -cp "$temp/classes" ee.forgr.capacitor_updater.PolicyFixture "$temp/fixtures"
printf '\n// intentionally tampered fixture\n' >> "$temp/package/android/src/main/java/ee/forgr/capacitor_updater/CapgoUpdater.java"
if CAPGO_PACKAGE_ROOT="$temp/package" node "$here/patch-capgo-local.mjs"; then
  echo "ERROR: patch accepted drift" >&2; exit 1
fi
echo "PASS: pinned patch rejects drift"
