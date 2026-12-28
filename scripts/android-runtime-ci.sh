#!/usr/bin/env bash
set -euo pipefail
if [ ! -c /dev/kvm ]; then
  echo "::warning::Lumaplexa: emulador no ejecutado; KVM no disponible."
  echo 'Android: APK compilado; runtime pendiente (KVM no disponible).' >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
  [[ "${REQUIRE_ANDROID_RUNTIME:-0}" != 1 ]] || { echo 'AOSP runtime is required for this workflow.' >&2; exit 1; }
  exit 0
fi
sudo chmod a+rw /dev/kvm
SDK="${ANDROID_HOME:?}"
MANAGER="$SDK/cmdline-tools/19.0/bin/sdkmanager"
export ANDROID_USER_HOME="$RUNNER_TEMP/lumaplexa-android-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
set +o pipefail
yes | "$MANAGER" --sdk_root="$SDK" emulator 'system-images;android-35;default;x86_64'
set -o pipefail
echo no | "$SDK/cmdline-tools/19.0/bin/avdmanager" create avd --force --name lumaplexa_api35 --package 'system-images;android-35;default;x86_64' --device pixel_5
export PATH="$SDK/platform-tools:$PATH"
"$SDK/emulator/emulator" -avd lumaplexa_api35 -no-window -gpu swiftshader_indirect -no-audio -no-snapshot -no-boot-anim -memory 3072 -cores 2 -accel on > "$RUNNER_TEMP/lumaplexa-emulator.log" 2>&1 &
pid=$!
trap 'adb emu kill || true; kill "$pid" || true' EXIT
timeout 240 adb wait-for-device
for i in $(seq 1 90); do
  if [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; then break; fi
  kill -0 "$pid" || { tail -80 "$RUNNER_TEMP/lumaplexa-emulator.log"; exit 1; }
  sleep 4
done
test "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1
adb shell input keyevent 82 || true
adb shell svc power stayon true
# Wait for package manager and the first-boot launcher/IME to settle.
adb shell cmd package list packages > /dev/null
sleep 25
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb logcat -c
adb shell am instrument -w -r dev.osmanjimenez.lumaplexa.test/androidx.test.runner.AndroidJUnitRunner | tee "$RUNNER_TEMP/lumaplexa-instrumentation.log"
adb logcat -d > "$RUNNER_TEMP/lumaplexa-logcat.log" || true
adb exec-out run-as dev.osmanjimenez.lumaplexa cat files/native-failure.png > "$RUNNER_TEMP/lumaplexa-native-failure.png" 2>/dev/null || rm -f "$RUNNER_TEMP/lumaplexa-native-failure.png"
if [[ "${PHOTOLAYRA_OTA_FIXTURE:-false}" == true ]]; then
  grep -Eq 'OK \(3 tests\)' "$RUNNER_TEMP/lumaplexa-instrumentation.log"
else
  grep -Eq 'OK \(2 tests\)' "$RUNNER_TEMP/lumaplexa-instrumentation.log"
fi
! grep -Eq 'Capacitor.*(methodData:|\"data\":\"iVBOR)' "$RUNNER_TEMP/lumaplexa-logcat.log"
! grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed' "$RUNNER_TEMP/lumaplexa-instrumentation.log"
echo 'Android: smoke real ejecutado en AOSP API 35.' >> "${GITHUB_STEP_SUMMARY:-/dev/stdout}"
