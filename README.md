# カメリコ 〜カメラ機材を管理するアプリ〜

カメラ機材の**保有総額**・**保管場所**・**持ち出しセット（デッキ）**を、端末の中だけで管理するアプリです。『アトリコ』（`scratch/art-supply-manager`）の構成とデザインを土台に、カメラ機材向けに作り直しました。

- Web版（GitHub Pages）と iOS アプリ（Capacitor）で同じソースが動く
- 維持費0円（IndexedDB + localStorage + GitHub Pages + Cloudflare Workers 無料枠）
- 絵文字なし・ウォームアイボリー基調・ライト／ダーク両対応

## 画面

| タブ | できること |
| --- | --- |
| 機材 | 保有総額（`¥1,248,500` / `18点`）を大きく表示。目のアイコンで `¥***,***` に隠せる。保管場所（防湿庫・カメラバッグ・自宅・スタジオ・お気に入り）で絞る。買うもの・お気に入りの絞り込み、並べ替え。 |
| デッキ | 持ち出しセットの一覧。各カードに点数・合計金額・チェックの進み具合。開くと出発前チェックリスト（1点ずつチェック、`5 / 7 確認済み`、すべて未チェックに戻す）。取材用・旅行用大・旅行用小のプリセットからワンタップ作成、名前変更・複製・削除。 |
| カタログ | メーカー ＞ シリーズの五十音順アコーディオン（右端に件数）。検索。「＋」で自分の機材へ（価格・JAN・型番を引き継ぐ）。 |
| 検索 | キーワード検索（自分の機材＋カタログ）、JAN手入力の照合、バーコード読取、手動登録。 |
| 設定 | カテゴリ別の保有額グラフ、テーマ（自動／ライト／ダーク）、金額の表示・非表示、JSON/CSVバックアップと復元、iCloudバックアップ、チュートリアル、サンプル投入、全データ削除。 |

## データの持ち方

```js
// localStorage: camera-gear-manager/v1（同じ内容を IndexedDB にも複製）
{
  version: 1,
  items: [{
    id, name, maker, category, model, jan, price, qty,
    serial, memo, folderId, favorite, need, imageUrl, createdAt, updatedAt
  }],
  folders: [{ id, name, color }],           // 防湿庫 / カメラバッグ / 自宅 / スタジオ
  decks: [{
    id, name, presetId, memo,
    entries: [{ itemId, qty }],             // 機材そのものは複製しない
    checked: ['itemId', ...],               // 出発前チェック
    createdAt, updatedAt
  }],
  settings: { theme, maskAmounts, sort, currentFolder, facing },
  updatedAt
}
```

- お気に入りは `favorite` の付いた機材を集める仮想フォルダ（`favorites`）で、実フォルダを持ちません。
- デッキの合計金額は「機材の現在の価格 × 必要数量」。機材の価格を直すとデッキの合計も変わります。
- 必要数量が所持数を超える行は「所持数を超えています」と表示（買い足しの目安）。
- 写真だけは IndexedDB（`camera-gear-images`）に JPEG で保存し、JSONバックアップ／iCloud には含めません。

## 構成

```
index.html              画面（アイコンはSVGスプライト）
styles.css              ウォームアイボリー／ダーク、下部タブ、シート
app.js                  画面の操作と描画
core.js                 データ・計算・検索・保存・バックアップ（DOMなし）
deck.js                 デッキとチェックリストの計算（DOMなし）
jan-database.js         内蔵カタログの組み立て（メーカー＞シリーズ）
data/jan-part-1.js      カメラ用品JAN辞書 3,258件（11要素の配列）
images.js               写真（IndexedDB）とJANからの商品画像
scanner.js              バーコード読取の方式選び（ネイティブ／BarcodeDetector／html5-qrcode）
icloud.js               iCloud自動バックアップ（iOSのみ）
admob.js                AdMobバナー（いまはテスト広告・ネイティブだけ）
export-file.js          JSON/CSVの書き出し（iOSは共有シート、Webはダウンロード）
samples.js              サンプル機材10点・デッキ3つ
sw.js / manifest.webmanifest / icon* / apple-touch-icon.png
scripts/build.mjs       www/ へ公開ファイルをコピー
scripts/configure-ios.mjs   Info.plist / Podfile / entitlements / pbxproj を整える
scripts/generate-ios-assets.py  AppIcon（1024・RGB）とWebアイコン
scripts/distribute-testflight.mjs  TestFlightの内部グループへ自動配信（ASC API）
plugins/cameriko-barcode-scanner/  AVFoundation のバーコード読取（ローカルPod）
plugins/cameriko-icloud-sync/      NSUbiquitousKeyValueStore（ローカルPod）
tests/                  node --test（77テスト）
```

## 開発

```bash
npm test            # node --test tests/*.test.js
npm run build       # www/ を作る（公開ファイルのコピー）
npm run serve       # http://localhost:8080 で確認
```

iOS（Mac または GitHub Actions）:

```bash
npm install
npm run build
npx cap add ios                 # 初回だけ
npx cap sync ios
node scripts/configure-ios.mjs
python3 scripts/generate-ios-assets.py
npx cap open ios
```

`.github/workflows/ios-build.yml` は、テスト → アイコン生成 → www 作成 → Cap sync →
Pod install → 署名なしの Xcode ビルド検証までを macOS ランナーで行います。

## iOS に関して、まだ済んでいないこと

1. **App Store Connect へのアプリ登録**（Apple ID / ASC_APP_ID が未取得）。
   登録後に `.github/workflows/ios-build.yml` へ、アトリコと同じ
   Archive → Export → Upload → `scripts/distribute-testflight.mjs` の手順を足せます。
2. **AdMob のカメリコ用アプリ登録**。いまは `admob.js` の `USE_TEST_ADS = true` で
   Google 公式のテスト広告を使い、`scripts/configure-ios.mjs` の `ADMOB_APP_ID` も
   テスト用アプリIDに揃えています（テストで一致を検査）。本番提出のときだけ、
   本番のアプリID・バナーIDへ差し替えて `USE_TEST_ADS = false` にします。
3. **iCloud の Capability**。entitlements と Pod は同梱済みですが、Apple Developer の
   App ID で iCloud（キー・バリュー保存）を有効にする必要があります。
4. **アイコン**。`resources/icon-1024.png` は images コマンドで生成した仮のアイコンです。
   差し替えたら `python3 scripts/generate-ios-assets.py` を再実行してください。

## カタログ

`data/jan-part-1.js` は、ケンコー・トキナー公式と JANCODE DATABASE から集めた
カメラ用品 3,258 件です（チェックディジット検証済み・JAN重複なし）。形式は11要素の配列:

```
[JAN, 商品名, メーカー, カテゴリ, 規格, サイズ, 型番, 出典, シリーズ, キーワード, 価格]
```

`jan-database.js` の `normalizeEntry` が次のように整えます。

- カテゴリは7分類（`body` → ボディ、`lens` → レンズ、…）へ
- **メーカーが空の503件は「その他」**（推測でメーカーを埋めない）
- **シリーズが空の2,999件は「その他（カテゴリ名）」**（1つの巨大な塊にしない）
- **価格が 0 のレコードは `null`**（0円と表示しない）
- `{jan, name, ...}` の object 形式も読める

商品画像は `images.js` の楽天画像中継サーバー
（`https://rakuten-image-proxy.shodai121ueda.workers.dev`）を使い、**JAN完全一致**の
画像だけを表示します。見つからない場合は似た商品の画像で補いません。
データを差し替えるときは、同じ11要素の配列を `data/jan-part-2.js` として足し、
`jan-database.js` の `PARTS` に加えるだけで件数が増えます。

## テスト

`npm test` で 77 件。主な範囲:

- `core.test.js` — 機材の生成・総額・カテゴリ集計・金額マスク・JAN正規化・検索の揺れ・
  状態の補正・バックアップの往復・まとめる復元・CSV・localStorage 保存
- `deck.test.js` — デッキ作成・数量・合計金額・所持超過・消えた機材・チェックとリセット・
  名前変更・複製・機材削除の連動
- `jan.test.js` — 3,258件のJAN妥当性と重複・メーカー空→その他・シリーズ空のまとめ・
  メーカー＞シリーズの並び・完全一致照合・検索・価格の引き継ぎ
- `ios.test.js` — Info.plist（名前・カメラ・写真・暗号化・広告）・Podfile・entitlements・
  pbxproj・Capacitor のプラグイン登録・capacitor.config.json
- `admob.test.js` — テスト広告・Info.plist との一致・ネイティブ限定・ATT の扱い
- `icloud.test.js` — バックアップ文字列・上限・起動時の判断・状態文
- `samples.test.js` — サンプルのJANがカタログに実在し、名前・価格が一致
- `build.test.js` — www へのコピー・5タブ（デッキが2番目）・絵文字なし・
  アトリコの文言が残っていない・アイボリー／ダーク・SW・PWA・法務ページ

画面の動作確認は jsdom（開発環境の一時スクリプト）で、サンプル投入 → 総額・マスク → 保管場所 → デッキのチェックと
リセット → カタログ追加 → 検索 → JAN照合 → 設定のグラフ → localStorage 保存まで
通しで確かめています（コンソールエラーなし）。

## 表記とプライバシー

- 端末内に保存するのは機材・価格・数量・デッキ・メモ・写真・設定だけ。当方のサーバーへ送りません。
- 通信は、利用者が「JANから画像を取得」を押したときの中継サーバー（JANのみ送信）と、
  iOSの広告・iCloudバックアップだけです。詳細は `privacy.html`。
- 公開リポジトリに生活圏の地名・自宅周辺の座標などは入れていません。サンプルも商品データだけです。

## 同梱ライブラリ

- `vendor/html5-qrcode.min.js` — Apache-2.0（`vendor/html5-qrcode.LICENSE`）。CDNからは読まず、同梱して使います。

© 2026 お絵描き楽しも委員会（しょうだい）
