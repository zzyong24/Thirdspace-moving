#!/bin/bash
set -euo pipefail

dmg_path="$1"
mount_dir="$(mktemp -d /tmp/moving-dmg.XXXXXX)"
cleanup() {
  hdiutil detach "$mount_dir" -quiet || true
  rmdir "$mount_dir" 2>/dev/null || true
}
trap cleanup EXIT

hdiutil attach "$dmg_path" -nobrowse -readonly -mountpoint "$mount_dir" -quiet
app_path="$(find "$mount_dir" -maxdepth 1 -name '*.app' -print -quit)"
test -n "$app_path"
codesign --verify --deep --strict --verbose=2 "$app_path"
smoke_output="$($app_path/Contents/MacOS/媒措Moving --package-smoke 2>&1)"
printf '%s\n' "$smoke_output"
printf '%s\n' "$smoke_output" | grep -q 'MOVING_PACKAGE_SMOKE_V1'
printf '%s\n' "$smoke_output" | grep -q '"ok":true'
