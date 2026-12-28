#!/usr/bin/env bash
set -euo pipefail
work="$(mktemp -d "${RUNNER_TEMP:-/tmp}/photolayra-capgo-audit.XXXXXXXX")"
trap 'rm -rf -- "$work"' EXIT
curl -fsSL --max-time 60 --retry 2 https://registry.npmjs.org/@capgo/capacitor-updater/-/capacitor-updater-9.1.9.tgz -o "$work/capgo.tgz"
(cd "$work" && printf '%s  %s\n' 'd733e50c834ece06bb79faa999e02209e0c7502bc6364911e0e05fdac0588bf4' capgo.tgz | sha256sum -c)
tar -xzf "$work/capgo.tgz" -C "$work" package/package.json package/android/src/main/java/ee/forgr/capacitor_updater/DownloadService.java package/android/src/main/java/ee/forgr/capacitor_updater/CapgoUpdater.java
export CAPGO_PACKAGE_ROOT="$work/package"
node scripts/harden-capgo-download.mjs
node scripts/harden-capgo-download.mjs
# Drift must fail closed, including a changed already-patched source.
printf '\n// simulated upstream drift\n' >> "$work/package/android/src/main/java/ee/forgr/capacitor_updater/DownloadService.java"
if node scripts/harden-capgo-download.mjs; then echo "Unexpected acceptance of altered Capgo code" >&2; exit 1; fi
echo "Pinned Capgo 9.1.9 transport and ZIP cap patch: exact SHA, idempotent, drift rejected."
