#!/usr/bin/env bash
# Runs the screen tests on the connected Android emulator (Amiva must be installed).
#   e2e/run.sh            all flows, then the alarms
#   e2e/run.sh flows      only the flows
#   e2e/run.sh alarms     only the alarms (they move the emulator's clock)
# Every flow starts with a CLEAN app: it deletes Amiva's data. That is why it refuses a real phone.
set -uo pipefail
cd "$(dirname "$0")"
what="${1:-all}"
out="${E2E_OUT:-results}"
mkdir -p "$out"

if [ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" != "1" ] && [ "$(adb shell getprop ro.boot.qemu | tr -d '\r')" != "1" ]; then
  echo "Ovo nije emulator. Testovi brišu podatke Amive, pa se ne pokreću na pravom telefonu." >&2
  exit 2
fi

# Android's own "isn't responding" windows (a slow emulator) must not cover Amiva.
adb shell settings put global hide_error_dialogs 1
adb shell am force-stop com.google.android.apps.nexuslauncher

for f in documents/*.png; do adb push "$f" /sdcard/Download/ >/dev/null; done
for f in documents/*.png; do
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file:///sdcard/Download/$(basename "$f")" >/dev/null
done

failed=0
if [ "$what" != "alarms" ]; then
  maestro test --format junit --output "$out/flows.xml" --debug-output "$out/debug" flows || failed=1
fi

# Waits until a notification with this text is posted (its title or body, not the name of a channel). The screen is off, as on a table at night.
notified() { # text, seconds
  for _ in $(seq 1 "$2"); do
    # Into a variable first: with pipefail, "grep -q" closing the pipe early would look like a failure.
    posted=$(adb shell dumpsys notification --noredact | grep -E "android\.(title|text|bigText)=" || true)
    case "$posted" in *"$1"*) return 0 ;; esac
    sleep 1
  done
  return 1
}
check() { # id and what, text, seconds
  if notified "$2" "$3"; then
    echo "PROŠAO  $1" | tee -a "$out/alarms.txt"
  else
    echo "PAO     $1" | tee -a "$out/alarms.txt"
    echo "Obaveštenja na telefonu: ${posted:-nema}"
    adb shell dumpsys alarm | grep -A4 "com.sestramedi.app" | head -40 || true
    failed=1
  fi
}
planned() { adb shell dumpsys alarm | grep -c "com.sestramedi.app" || true; }

if [ "$what" != "flows" ]; then
  : > "$out/alarms.txt"
  # Android 14 and later do not allow exact alarms until the user turns them on in system settings.
  # Without it the test alarm may come up to 45 seconds late, so it is allowed here first.
  adb shell appops set com.sestramedi.app SCHEDULE_EXACT_ALARM allow
  if maestro test --debug-output "$out/debug" alarms/01-probni-alarm.yaml; then
    adb shell input keyevent KEYCODE_SLEEP
    check "AL-01 probni alarm dok je ekran ugašen" "Probni alarm" 90
    adb shell input keyevent KEYCODE_WAKEUP
    adb shell wm dismiss-keyguard
  else failed=1; fi

  if maestro test --debug-output "$out/debug" alarms/02-ukljuci-podsetnike.yaml; then
    adb root >/dev/null; sleep 3; adb wait-for-device
    adb shell settings put global auto_time 0
    day=$(adb shell 'date -d "@$(( $(date +%s) + 86400 ))" +%m%d' | tr -d '\r')
    year=$(adb shell 'date -d "@$(( $(date +%s) + 86400 ))" +%Y' | tr -d '\r')
    adb shell input keyevent KEYCODE_SLEEP
    adb shell date "${day}0749${year}.40" >/dev/null
    check "AL-02 podsetnik 10 minuta pre (08:00)" "Za 10 min, u 08:00" 90
    adb shell date "${day}0759${year}.40" >/dev/null
    check "AL-02 podsetnik u vreme leka (08:00)" "Sada, u 08:00" 90
    before=$(planned)
    adb reboot; adb wait-for-device
    until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; do sleep 2; done
    sleep 45
    after=$(planned)
    if [ "$after" -gt 0 ]; then echo "PROŠAO  AL-04 alarmi postoje posle ponovnog paljenja ($before pre, $after posle)"
    else echo "PAO     AL-04 posle ponovnog paljenja nema alarma ($before pre)"; failed=1; fi | tee -a "$out/alarms.txt"
    [ "$after" -gt 0 ] || failed=1
  else failed=1; fi
fi
exit $failed
