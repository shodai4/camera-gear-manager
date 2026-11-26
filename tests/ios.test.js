import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ADMOB_APP_ID, APP_BUNDLE_NAME, APP_DISPLAY_NAME, CONFIG_ENTRIES, ICLOUD_ENTITLEMENT_VALUE,
  ICLOUD_PLUGIN_CLASS, MINIMUM_IOS_VERSION, SCANNER_PLUGIN_CLASS, addEntitlementSetting,
  configureCapConfigContent, configureContent, configurePodfileContent, configureProjectContent,
  entitlementsContent, verifyCapConfigContent, verifyContent, verifyEntitlementsContent,
  verifyPodfileContent, verifyProjectContent,
} from '../scripts/configure-ios.mjs';

const samplePlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
\t<key>CFBundleDisplayName</key>
\t<string>App</string>
\t<key>CFBundleName</key>
\t<string>App</string>
</dict>
</plist>
`;

const samplePodfile = `platform :ios, '13.0'
use_frameworks!

target 'App' do
  capacitor_pods
end
`;

const sampleProject = `PRODUCT_BUNDLE_IDENTIFIER = com.shodai4.cameragearmanager;
IPHONEOS_DEPLOYMENT_TARGET = 13.0;
PRODUCT_BUNDLE_IDENTIFIER = com.shodai4.cameragearmanager;
IPHONEOS_DEPLOYMENT_TARGET = 14.0;
`;

test('アプリ名・バンドル・iOS最低版がカメリコ用', () => {
  assert.equal(APP_DISPLAY_NAME, 'カメリコ');
  assert.equal(APP_BUNDLE_NAME, 'カメリコ');
  assert.equal(MINIMUM_IOS_VERSION, '15.0');
});

test('Info.plist の必須項目（名前・カメラ・写真・暗号化・広告）', () => {
  const keys = Object.fromEntries(CONFIG_ENTRIES.map((entry) => [entry.key, entry.value]));
  assert.equal(keys.CFBundleDisplayName, '<string>カメリコ</string>');
  assert.equal(keys.CFBundleName, '<string>カメリコ</string>');
  assert.match(keys.NSCameraUsageDescription, /バーコード/);
  assert.match(keys.NSPhotoLibraryUsageDescription, /写真/);
  assert.equal(keys.ITSAppUsesNonExemptEncryption, '<false/>');
  assert.match(keys.UISupportedInterfaceOrientations, /UIInterfaceOrientationPortrait/);
  assert.equal(keys.GADApplicationIdentifier, `<string>${ADMOB_APP_ID}</string>`);
  assert.match(keys.NSUserTrackingUsageDescription, /機材/);
});

test('Info.plist に無いキーを足し、違う値を直し、二重にしない', () => {
  const first = configureContent(samplePlist);
  assert.equal(first.modified, true);
  assert.deepEqual(verifyContent(first.content), []);
  assert.match(first.content, /<key>CFBundleDisplayName<\/key>\n\t<string>カメリコ<\/string>/);
  const again = configureContent(first.content);
  assert.equal(again.modified, false);
  assert.equal((again.content.match(/<key>NSCameraUsageDescription<\/key>/g) || []).length, 1);
  assert.equal((again.content.match(/<dict>/g) || []).length, (again.content.match(/<\/dict>/g) || []).length);
});

test('古い値でも上書きする（アプリ名・広告ID）', () => {
  const result = configureContent(`<plist><dict>
<key>CFBundleDisplayName</key>
<string>アトリコ</string>
<key>GADApplicationIdentifier</key>
<string>ca-app-pub-0000000000000000~0000000000</string>
</dict></plist>`);
  assert.match(result.content, /<string>カメリコ<\/string>/);
  assert.match(result.content, new RegExp(`<string>${ADMOB_APP_ID.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</string>`));
  assert.deepEqual(verifyContent(result.content), []);
});

test('Podfile は iOS 15 に揃え、UMP固定・読取・iCloudのローカルPodを1つずつ入れる', () => {
  const result = configurePodfileContent(samplePodfile);
  assert.match(result.content, /platform :ios, '15\.0'/);
  assert.match(result.content, /pod 'GoogleUserMessagingPlatform', '~> 2\.7'/);
  assert.match(result.content, /pod 'CamerikoBarcodeScanner', :path => '\.\.\/\.\.\/plugins\/cameriko-barcode-scanner'/);
  assert.match(result.content, /pod 'CamerikoICloudSync', :path => '\.\.\/\.\.\/plugins\/cameriko-icloud-sync'/);
  assert.deepEqual(verifyPodfileContent(result.content), []);
  const again = configurePodfileContent(result.content);
  assert.equal(again.modified, false);
  assert.equal((again.content.match(/pod 'CamerikoBarcodeScanner'/g) || []).length, 1);
});

test('iCloud の entitlements はチームID＋カメリコのバンドルID', () => {
  const text = entitlementsContent();
  assert.match(text, /com\.apple\.developer\.ubiquity-kvstore-identifier/);
  assert.equal(ICLOUD_ENTITLEMENT_VALUE, '$(TeamIdentifierPrefix)com.shodai4.cameragearmanager');
  assert.match(text, /\$\(TeamIdentifierPrefix\)com\.shodai4\.cameragearmanager/);
  assert.deepEqual(verifyEntitlementsContent(text), []);
});

test('Xcode プロジェクトは iOS 15 へ上げ、署名の entitlements を全構成に入れる', () => {
  const result = configureProjectContent(sampleProject);
  assert.equal(result.raised, 2);
  assert.match(result.content, /IPHONEOS_DEPLOYMENT_TARGET = 15\.0;/);
  const entitlements = (result.content.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) || []).length;
  assert.equal(entitlements, 2);
  assert.deepEqual(verifyProjectContent(result.content), []);
  assert.equal(addEntitlementSetting(result.content), result.content);
});

test('capacitor.config.json にローカルPodの2クラスを登録する', () => {
  const result = configureCapConfigContent('{"appId":"com.shodai4.cameragearmanager"}');
  assert.equal(result.modified, true);
  assert.deepEqual(verifyCapConfigContent(result.content, SCANNER_PLUGIN_CLASS), []);
  const both = configureCapConfigContent(result.content, ICLOUD_PLUGIN_CLASS);
  assert.match(both.content, /CamerikoBarcodeScannerPlugin/);
  assert.match(both.content, /CamerikoICloudSyncPlugin/);
});

test('capacitor.config.json はアプリID・名前・Webディレクトリが正しい', () => {
  const config = JSON.parse(fs.readFileSync(new URL('../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(config.appId, 'com.shodai4.cameragearmanager');
  assert.equal(config.appName, 'カメリコ');
  assert.equal(config.webDir, 'www');
  assert.equal(config.ios.backgroundColor, '#f1efe9');
});

test('iOS の CI はカメリコの名前・バンドルで検査する', () => {
  // ビルド処理は ci-ios.sh に集約され、ワークフローはそれを呼ぶだけ
  const yml = fs.readFileSync(new URL('../.github/workflows/ios-build.yml', import.meta.url), 'utf8');
  const sh = fs.readFileSync(new URL('../scripts/ci-ios.sh', import.meta.url), 'utf8');
  const configure = fs.readFileSync(new URL('../scripts/configure-ios.mjs', import.meta.url), 'utf8');
  assert.match(yml, /bash scripts\/ci-ios\.sh/);
  assert.match(sh, /APP_NAME="\$\{APP_NAME:-カメリコ\}"/);
  assert.match(sh, /BUNDLE_ID="\$\{BUNDLE_ID:-com\.shodai4\.cameragearmanager\}"/);
  assert.match(sh, /NSCameraUsageDescription/);
  assert.match(sh, /npm test/);
  assert.match(configure, /CODE_SIGN_ENTITLEMENTS/);
});
