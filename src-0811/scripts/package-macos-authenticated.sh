#!/bin/bash
set -euo pipefail

identity="${MOVING_MAC_IDENTITY:-Developer ID Application: zhu zyong (2K9D3QH3YJ)}"
builder_identity="${identity#Developer ID Application: }"
profile="${MOVING_NOTARY_KEYCHAIN_PROFILE:-}"
notary_keychain="${MOVING_NOTARY_KEYCHAIN_PATH:-}"
if [[ -z "$profile" ]]; then
  echo "MOVING_NOTARY_KEYCHAIN_PROFILE is required; refusing to label a non-notarized build authenticated" >&2
  exit 2
fi

npm run release:prepare
CSC_NAME="$builder_identity" npx electron-builder --config electron-builder.yml --mac dmg --arm64

app_path="release/mac-arm64/媒措Moving.app"
dmg_path="release/Meicuo-Moving-1.0.0-mac-arm64.dmg"
codesign --verify --deep --strict --verbose=2 "$app_path"
codesign -dv --verbose=4 "$app_path" 2>&1 | grep -F "TeamIdentifier=2K9D3QH3YJ"
codesign --force --timestamp --sign "$identity" "$dmg_path"
codesign --verify --strict --verbose=2 "$dmg_path"
if [[ -n "$notary_keychain" ]]; then
  xcrun notarytool submit "$dmg_path" --keychain-profile "$profile" --keychain "$notary_keychain" --wait --output-format json > release/macos-notarization.json
else
  xcrun notarytool submit "$dmg_path" --keychain-profile "$profile" --wait --output-format json > release/macos-notarization.json
fi
node -e 'const fs=require("node:fs");const x=JSON.parse(fs.readFileSync("release/macos-notarization.json","utf8"));if(x.status!=="Accepted")throw new Error(`notarization ${x.status||"unknown"}`)'
xcrun stapler staple "$dmg_path"
xcrun stapler validate "$dmg_path"
spctl --assess --type open --context context:primary-signature --verbose=4 "$dmg_path"
bash scripts/smoke-macos-dmg.sh "$dmg_path"
echo "authenticated macOS DMG ready: $dmg_path"
