#!/usr/bin/env bash
set -euo pipefail
SDK="$RUNNER_TEMP/owner-android-sdk"
ARCHIVE="$RUNNER_TEMP/owner-android-tools.zip"
curl --fail --location --retry 3 'https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip' -o "$ARCHIVE"
echo "5fdcc763663eefb86a5b8879697aa6088b041e70  $ARCHIVE" | sha1sum -c -
mkdir -p "$SDK/cmdline-tools"
unzip -q "$ARCHIVE" -d "$RUNNER_TEMP/owner-android-tools"
mv "$RUNNER_TEMP/owner-android-tools/cmdline-tools" "$SDK/cmdline-tools/19.0"
export ANDROID_HOME="$SDK" ANDROID_SDK_ROOT="$SDK"
export PATH="$SDK/cmdline-tools/19.0/bin:$SDK/platform-tools:$PATH"
echo "ANDROID_HOME=$SDK" >> "$GITHUB_ENV"
echo "ANDROID_SDK_ROOT=$SDK" >> "$GITHUB_ENV"
echo "$SDK/cmdline-tools/19.0/bin" >> "$GITHUB_PATH"
echo "$SDK/platform-tools" >> "$GITHUB_PATH"
(set +o pipefail; yes | sdkmanager --sdk_root="$SDK" --licenses >/dev/null)
sdkmanager --sdk_root="$SDK" "platforms;android-37.0" "build-tools;36.0.0" "platform-tools"
