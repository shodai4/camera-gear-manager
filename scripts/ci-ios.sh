#!/usr/bin/env bash
set -euo pipefail

APP_NAME="${APP_NAME:-カメリコ}"
BUNDLE_ID="${BUNDLE_ID:-com.shodai4.cameragearmanager}"
MARKETING_VERSION="${MARKETING_VERSION:-1.0}"
ASC_APP_ID="${ASC_APP_ID:-6839725840}"
RUN_NUMBER="${GITHUB_RUN_NUMBER:-1}"
TEMP_DIR="${RUNNER_TEMP:-/tmp}"

cleanup() {
  rm -rf "$HOME/.appstoreconnect/private_keys"
  rm -f "$TEMP_DIR"/AuthKey_*.p8 "$TEMP_DIR/upload.log" "$TEMP_DIR/ExportOptions.plist" "$TEMP_DIR/ipa-info.plist" 2>/dev/null || true
}
trap cleanup EXIT

echo "=== 1. Unit Tests ==="
npm test

echo "=== 2. Generate App Icon & Splash ==="
python3 scripts/generate-ios-assets.py

echo "=== 3. Build Web Assets ==="
npm run build

echo "=== 4. Check Xcode & CocoaPods ==="
xcodebuild -version
pod --version

echo "=== 5. Sync Capacitor iOS Project ==="
if [ ! -d "ios" ]; then
  npx cap add ios
fi
npx cap sync ios
node scripts/configure-ios.mjs
node scripts/setup-ios-assets.mjs

echo "=== 6. Install Pods ==="
(
  cd ios/App
  pod install
  test -f Podfile.lock
)

echo "=== 7. Verify Info.plist, Icons & Web Assets ==="
PLIST="ios/App/App/Info.plist"
grep -q "<string>${APP_NAME}</string>" "$PLIST"
grep -q '<key>NSCameraUsageDescription</key>' "$PLIST"
grep -q '<key>NSPhotoLibraryUsageDescription</key>' "$PLIST"
grep -A1 '<key>ITSAppUsesNonExemptEncryption</key>' "$PLIST" | grep -q '<false/>'
grep -q '<key>UISupportedInterfaceOrientations</key>' "$PLIST"
test -f ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-1024x1024@1x.png
test -f www/index.html
test -f www/deck.js
test -f www/vendor/html5-qrcode.min.js
/usr/libexec/PlistBuddy -c "Print :CFBundleDisplayName" "$PLIST"
/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$PLIST" || true

echo "=== 8. Clean & Compile (no signing) ==="
(
  cd ios/App
  xcodebuild -workspace App.xcworkspace \
    -scheme App \
    -configuration Release \
    -destination 'generic/platform=iOS' \
    clean build \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    COMPILER_INDEX_STORE_ENABLE=NO
)

echo "=== 9. Check App Store Connect Secrets ==="
PRIVATE_KEY="${APP_STORE_CONNECT_PRIVATE_KEY:-}"
KEY_ID="${APP_STORE_CONNECT_KEY_ID:-}"
ISSUER_ID="${APP_STORE_CONNECT_ISSUER_ID:-}"
TEAM_ID="${APPLE_TEAM_ID:-}"

if [ -z "$PRIVATE_KEY" ] || [ -z "$KEY_ID" ] || [ -z "$ISSUER_ID" ] || [ -z "$TEAM_ID" ]; then
  echo "Signing secrets missing; skipping archive/upload."
  exit 0
fi

echo "=== 10. Install API Key (.p8) ==="
KEY_DIR="$HOME/.appstoreconnect/private_keys"
mkdir -p "$KEY_DIR"
printf '%s\n' "$PRIVATE_KEY" > "$KEY_DIR/AuthKey_${KEY_ID}.p8"
chmod 600 "$KEY_DIR/AuthKey_${KEY_ID}.p8"
KEY_PATH="$TEMP_DIR/AuthKey_${KEY_ID}.p8"
printf '%s\n' "$PRIVATE_KEY" > "$KEY_PATH"
chmod 600 "$KEY_PATH"

echo "=== 11. Archive iOS App ==="
ARCHIVE_PATH="$TEMP_DIR/Cameriko.xcarchive"
rm -rf "$ARCHIVE_PATH"
(
  cd ios/App
  xcodebuild -workspace App.xcworkspace \
    -scheme App \
    -configuration Release \
    -destination 'generic/platform=iOS' \
    -archivePath "$ARCHIVE_PATH" \
    -allowProvisioningUpdates \
    -authenticationKeyPath "$KEY_PATH" \
    -authenticationKeyID "$KEY_ID" \
    -authenticationKeyIssuerID "$ISSUER_ID" \
    archive \
    DEVELOPMENT_TEAM="$TEAM_ID" \
    MARKETING_VERSION="$MARKETING_VERSION" \
    CURRENT_PROJECT_VERSION="$RUN_NUMBER" \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGN_IDENTITY=""
)

echo "=== 12. Generate ExportOptions.plist ==="
cat << PLIST_EOF > "$TEMP_DIR/ExportOptions.plist"
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>teamID</key>
  <string>${TEAM_ID}</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>destination</key>
  <string>export</string>
  <key>manageAppVersionAndBuildNumber</key>
  <true/>
  <key>uploadSymbols</key>
  <true/>
  <key>stripSwiftSymbols</key>
  <true/>
</dict>
</plist>
PLIST_EOF
plutil -lint "$TEMP_DIR/ExportOptions.plist"

echo "=== 13. Export IPA ==="
EXPORT_DIR="$TEMP_DIR/export"
rm -rf "$EXPORT_DIR"
mkdir -p "$EXPORT_DIR"
xcodebuild -exportArchive \
  -archivePath "$ARCHIVE_PATH" \
  -exportOptionsPlist "$TEMP_DIR/ExportOptions.plist" \
  -exportPath "$EXPORT_DIR" \
  -allowProvisioningUpdates \
  -authenticationKeyPath "$KEY_PATH" \
  -authenticationKeyID "$KEY_ID" \
  -authenticationKeyIssuerID "$ISSUER_ID"

echo "=== 14. Upload IPA to TestFlight ==="
IPA_PATH=$(ls -1 "$EXPORT_DIR/"*.ipa 2>/dev/null | head -n 1 || true)
test -n "$IPA_PATH"
if xcrun altool --upload-app -f "$IPA_PATH" -t ios \
     --apiKey "$KEY_ID" \
     --apiIssuer "$ISSUER_ID" \
     > "$TEMP_DIR/upload.log" 2>&1; then
  cat "$TEMP_DIR/upload.log"
else
  cat "$TEMP_DIR/upload.log" || true
  xcrun iTMSTransporter -m upload -assetFile "$IPA_PATH" \
    -apiKey "$KEY_ID" \
    -apiIssuer "$ISSUER_ID" \
    -v informational
fi

echo "=== 15. Distribute to TestFlight Group ==="
ACTUAL=""
unzip -p "$IPA_PATH" "Payload/*.app/Info.plist" > "$TEMP_DIR/ipa-info.plist" 2>/dev/null || true
ACTUAL=$(plutil -extract CFBundleVersion raw -o - "$TEMP_DIR/ipa-info.plist" 2>/dev/null | tr -dc '0-9' || true)
if [ -n "$ACTUAL" ]; then
  echo "[CI] IPA CFBundleVersion: $ACTUAL (planned: $RUN_NUMBER)"
  export ASC_BUILD_NUMBER="$ACTUAL"
else
  echo "[CI] IPA CFBundleVersion not readable; using $RUN_NUMBER"
  export ASC_BUILD_NUMBER="$RUN_NUMBER"
fi

export ASC_KEY_ID="$KEY_ID"
export ASC_ISSUER_ID="$ISSUER_ID"
export ASC_PRIVATE_KEY="$PRIVATE_KEY"
export ASC_APP_ID="$ASC_APP_ID"
export ASC_BETA_GROUP_NAME="開発テスト"
node scripts/distribute-testflight.mjs
