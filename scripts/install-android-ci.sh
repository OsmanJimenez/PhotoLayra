#!/usr/bin/env bash
set -euo pipefail
SDK="${RUNNER_TEMP:?}/photolayra-sdk"
mkdir -p "$SDK/cmdline-tools" "$RUNNER_TEMP/sdk-download"
curl -fsSL --retry 3 https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip -o "$RUNNER_TEMP/sdk-download/cli.zip"
echo "5fdcc763663eefb86a5b8879697aa6088b041e70  $RUNNER_TEMP/sdk-download/cli.zip" | sha1sum -c -
unzip -q "$RUNNER_TEMP/sdk-download/cli.zip" -d "$RUNNER_TEMP/sdk-download"
mv "$RUNNER_TEMP/sdk-download/cmdline-tools" "$SDK/cmdline-tools/19.0"
set +o pipefail
yes | "$SDK/cmdline-tools/19.0/bin/sdkmanager" --sdk_root="$SDK" 'platforms;android-37.0' 'build-tools;36.0.0' platform-tools
set -o pipefail
printf 'ANDROID_HOME=%s\nANDROID_SDK_ROOT=%s\n' "$SDK" "$SDK" >> "${GITHUB_ENV:?}"
