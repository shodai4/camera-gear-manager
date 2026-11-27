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
jan-database.js         内蔵カタログの組み立て（メーカー＞シリーズ・検索の文字列キャッシュ）
data/jan-part-1a.js     カメラ用品JAN辞書 4,011件（JANコードつき・11要素の配列）
data/jan-part-1b.js     カメラ用品JAN辞書 4,011件
data/jan-part-1c.js     カメラ用品JAN辞書 4,011件
data/jan-part-1d.js     カメラ用品JAN辞書 4,008件
data/jan-part-2.js      JANなしの主要機材 379件（型番・価格つき）
data/jan-part-3.js      主要メーカーの本体・レンズ・三脚・バッグ・メディア・照明 520件（価格つき）
data/jan-part-4.js      フィルター・純正バッテリー/グリップ・ジンバル・防湿庫・シネマ/高級機・サードパーティレンズ 525件（価格つき）
data/jan-part-5.js      Peak Design・SmallRig・Ulanzi/Falcam・Profoto・Godox・Hollyland・Aputure・NiSi 152件（メーカー公式/正規取扱店の税込価格）
data/jan-part-6.js      プロ機材・シネマ・スタジオ周辺機器 7,471件（システムファイブ／Ulanzi／NANLITE／Zhiyun の2026年11月28日時点の税込価格）
data/jan-part-7.js      フィルム名機・オールドレンズ・生産完了デジタル名機 97件（中古参考相場つき／JANなし）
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

内蔵カタログは **25,173件**（2026年11月28日時点）です。JANコードつきの辞書 16,041件
（`data/jan-part-1a.js`〜`1d.js` の4ファイル）と、価格つきのカタログ 9,132件
（`data/jan-part-2.js`〜`7.js`）を合わせたもので、**同じ型番＋メーカーが完全一致した21件だけ**
JANと実売価格を1件に統合しています（型番の揺れや名前の似た商品を推測でまとめることはしていません）。
形式はどのパートも11要素の配列です:

```
[JAN, 商品名, メーカー, カテゴリ, 規格, サイズ, 型番, 出典, シリーズ, キーワード, 価格]
```

`data/jan-part-1a.js`〜`1d.js` は、ケンコー・トキナー公式と JANCODE DATABASE から集めた
カメラ用品 16,041 件です（チェックディジット検証済み・JAN重複なし）。分割は1ファイルが
大きくなりすぎないようにしただけで、4つ合わせて1つの辞書です。
メーカー名の表記ゆれ（Laowa／LAOWA、Samsung／SAMSUNG など）は、綴りの大小文字・空白・記号の
違いだけを一番多い表記に揃えています（中の商品は変えていません）。
`data/jan-part-2.js` は、JANが分からない／無い主要機材 381 件です（キヤノン・ニコン・ソニー・
富士フイルム・パナソニック・OM SYSTEM・リコー・シグマ・タムロン・DJI・Godox・三脚・バッグ・
メディアなど）。価格は価格.com の税込実売参考価格（一部はキヤノンオンラインショップ・ニコンダイレクトの直販価格）で、
取れなかったものは 0（＝価格なし）です。
キヤノンRFレンズのうち価格が取れていないものは、キヤノン公式の製品一覧から名前だけを入れています。
JANは空文字にしてあり、バーコード照合には出ません。

`data/jan-part-3.js` は、価格.com の検索結果（2026年11月28日時点の税込実売参考価格）から足した
530 件です。ソニー（α1 II／α9 III／FX3・FX30／ZV-E1・ZV-E10 II）、富士フイルム（X-T5・X-H2・X-H2S・
X-S20・X-M5・GFX100 II・GFX100S II・XF/GFレンズ）、パナソニック（S5II・S5IIX・S9・GH7・G9II）、
OM SYSTEM（OM-1 Mark II・OM-5・OM-3・M.ZUIKO）、リコー／ペンタックス、シグマ・タムロン・トキナー・
コシナ・Viltrox・Samyang のレンズ（対応マウントは商品名の「[ソニーE用]」等から判定）、
Gitzo・Manfrotto・Leofoto・SLIK・ベルボン・Ulanzi・Peak Design の三脚、Peak Design・Shimoda・
PGYTECH・WANDRD・ロープロ・ハクバ・ThinkTANK のバッグ、ProGrade・Lexar・SanDisk・Nextorage・
キオクシア・ソニーのメディア、Godox・Profoto・Amaran・Zhiyun の照明、DJI・RODE・SmallRig の
動画音声まわりです。マウントが商品名から判定できないサードパーティレンズ（ライカM用の
フォクトレンダーVMなど）は、誤った相性を出さないため収録していません。

`data/jan-part-4.js` は、価格.com の検索結果（2026年11月28日時点の税込実売参考価格）から足した
526 件です。レンズフィルター（ケンコー ZXII／ZX C-PL／PRO1D Lotus II／ブラックミスト No.05・No.1／
バリアブルND、マルミ EXUS／DHG、ハクバ XC-PRO、K&F Concept NANO-X）を口径別に、純正の
バッテリーグリップ（BG-R10／BG-R20／MB-N12／MB-N14／VG-C4EM／VG-C5／VG-XT4）とチャージャー
（BC-QZ1）、ジンバル（Zhiyun WEEBILL 3S／CRANE 4 系）、防湿庫（東洋リビング オートクリーンドライ
ED-41／55／80／120、ハクバ E-ドライボックス KED-25／40／60／100）、シネマ／高級機（Blackmagic
PYXIS 6K・Pocket Cinema Camera、ライカ Q3／Q3 43／M11／SL3／D-LUX 8、ハッセルブラッド
X2D 100C・907X & CFV 100C）、ドローン（DJI Mavic 3 Pro／Air 3S／Avata 2／Mini 3 Pro）、
マイク（ゼンハイザー MKE 400／MKE 600、Hollyland LARK A1）、ストロボ（Godox X3／TT350／V350、
ニッシン Air10s）、サードパーティレンズ（Laowa／TTArtisan／7Artisans／Samyang／Viltrox／
シグマ・タムロンの対応マウント別）を収録しています。マウントが商品名から判定できないレンズは
パート3と同じ方針で収録していません。

`data/jan-part-5.js` は、価格.com に製品ページが無くパート4で見送った人気ブランド群 152 件です。
出典は システムファイブ（system5.jp の各メーカー取扱商品）、Ulanzi 日本公式ストア（ulanzi.jp）、
SmallRig 日本公式ストア（smallrig.com/jp）の 2026年11月28日時点の税込表示価格です。
Peak Design（Slide／Slide Lite／Leash／Cuff／Clutch／Capture V3／Anchor Links／Pro トライポッド／
テク・ウォッシュ・フィールド・シュー ポーチ／パッキング キューブ／エブリデイ・トラベル・アウトドア
のバッグ類）、SmallRig（α7 IV／α7C II／FX30／FX3／FX5／EOS R6 III・R6 V・R8 II／Z6III・ZR／
LUMIX 用ケージとL字ブラケット）、Ulanzi／Falcam（F38・F22 クイックリリース、VL49、C01 100W、
C60 RGB、MT-44、TreeRoot 三脚、A7RV・a7C II・ZR 用ケージ、TagBatt）、Profoto（A2／B10X デュオ／
Clic 各種）、Godox（AD100Pro／AD300Pro／AD600ProII と付属品）、Hollyland（Mars 4K／LARK M2S・M3／
Pyro 7 Ultra）、Aputure（LS 60d／LS 600c Pro／MC Pro／amaran）、NiSi（SWIFT VND／TRUE COLOR VND／
JetMag Pro）を収録しています。型番が公式ページの表記から取れない SmallRig のケージ類は型番を空にし、
商品名で引けるようにしています。

`data/jan-part-6.js` は、システムファイブ（system5.jp の Shopify 商品JSON `products.json`）を
主な出典に、Ulanzi 日本公式（ulanzi.jp）、NANLITE 日本公式（nanlite.jp）、Zhiyun 公式ストア
（store.zhiyun-tech.com）の 2026年11月28日時点の税込販売価格から、パート1〜5と重複しない
プロ機材・シネマ・スタジオ周辺機器 7,479 件を足したものです。Tilta 820／SIRUI 458／H&Y 434／
Laowa 354／Profoto 302／Godox 268／ハクバ 266／Aputure 189／matthews 181／Peak Design 169／
NiSi 157／NANLITE 131／Carl Zeiss 114／DJI 113／Zacuto 95／TIFFEN 93／Thypoch 91／メディア
（SanDisk・Lexar・Wise Advanced・OWC・Nextorage）／音声（SHURE・DPA・Neumann・Bubblebee・
ゼンハイザー・RODE・Deity・TASCAM）／モニター（ATOMOS・TVLogic・Osee・Marshall）／電源
（IDX・FXLION・SWIT・Core SWX・SUNEAST）／三脚・雲台（Sachtler・Libec・ACEBIL・E-IMAGE・
Vinten・iFootage・Fotopro・ベルボン・スリック・Gitzo）など。ボディは EOS R5 Mark II／R6 Mark III／
R8 Mark II／C50・C400、α7 IV・α7C・FX5、Z9・ZR・Z5II、X-T50・X-M5・GFX 100 II、LUMIX S1II・
S5M2X・S9・GH5 II・SHX1、PYXIS 6K/12K・URSA Cine 12K LF、Pocket 3 など 99 件、レンズは
SIRUI（Vision Prime／Saturn／Astra／IronStar／Aurora）、DZOFilm（Arles／Vespid／Pictor）、
Thypoch（Simera／Ksana／Eureka）、Laowa（Nanomorph／Proteus／Zero-D）、Carl Zeiss（ZM／Nano
Prime／Batis／Touit）、Canon CN-R、NANLITE・Aputure の LED など 947 件。マウントが商品名から
判定できないボディ・レンズは収録していません（PL・ライカM・XCD・DJI DL は「その他」）。

`data/jan-part-7.js` は、JANが付かない時代の**フィルム名機・オールドレンズ・生産完了デジタル名機**
97件です（パート1〜6と重複する機種は入れていません）。フィルムボディはキヤノン F-1／AE-1／AE-1
PROGRAM／A-1／T90／Canonet QL17 GIII、ニコン F／F2／F3／F4／F5／F6／FE2／FA／S3／SP、ペンタックス
SP（Spotmatic）／MX／6x7、オリンパス OM-1／OM-2／PEN-F（ハーフ）／XA、ミノルタ CLE／α-7／α-9、
コンタックス G1、ライカ M3／M4／M5／M7／IIIf／CL、ハッセルブラッド 500C/M／SWC、マミヤ 7／7II／
RB67 Pro SD／C330、ローライフレックス 2.8F／3.5F、ブロニカ SQ-A／ETRSi、リンホフ、トヨ、ポラロイド
SX-70。オールドレンズは M42（Super-Takumar・Flektogon・Biotar・Helios-44-2）、MFニッコール
（Ai-S 50mm F1.4／50mm F1.2／85mm F1.4／105mm F2.5／Noct-Nikkor）、FD（New FD 50mm F1.4／
85mm F1.2L）、EF名玉（50mm F1.2L／85mm F1.2L II／135mm F2L／24-70mm F2.8L II／70-200mm F2.8L IS II）、
ライカM（Summicron／Summilux／Elmarit）、C/Y ツァイス（Planar／Distagon／Sonnar）、OMズイコー、
MD/MCロッコール。デジタルは既存カタログに無かった EOS 5D Mark IV／6D Mark II／1D X Mark II、
D5／Z6／Z7、α6500、GH5 など。中古参考相場は、取得できた機種だけ出典つきで入れています
（`kakaku-used`＝価格.comの中古最安、`kakakuhikaku`＝中古相場の中央値、`mapcamera-used`＝
マップカメラの中古価格帯、`camera-metrics`＝中古相場、`sateiscope`＝中古販売観測）。取れなかった
ものは0（価格なし）で、推測では埋めていません。

`jan-database.js` の `normalizeEntry` が次のように整えます。

- カテゴリは7分類（`body` → ボディ、`lens` → レンズ、…）へ
- **JANが空の商品も収録**（商品名があれば有効）。JANが入っている場合は13桁だけ通す
- **メーカーが空の58件は「その他」**（推測でメーカーを埋めない）
- **シリーズが空の20,724件は「その他（カテゴリ名）」**（1つの巨大な塊にしない）
- **価格が 0 のレコードは `null`**（0円と表示しない）
- `{jan, name, ...}` の object 形式も読める

検索は1件ずつの検索用文字列（`_hay`）を最初に使ったときだけ作って覚えておき、
2回目からは文字列の `includes` だけで比べます（25,000件でも入力ごとに数ms）。
画面の初期表示が終わったあと `warmSearchCache()` が裏で少しずつ温めるので、
最初の入力でも待たされません。
カタログの木（メーカー＞シリーズ）は `catalogTree()` が一度だけ組み立てて使い回し、
閉じているメーカーの中身（シリーズと商品）は開いたときだけ作ります。

画面の行・商品の詳細・「機材に追加」は `catalogKey()` で受け渡します。JANがあればJAN、
無ければ `nojan:メーカー:型番`（型番が無ければ商品名）で、JANなしの商品も同じように
引けます・追加できます。JAN照合（`lookupJAN`）は13桁の完全一致だけです。

商品画像は `images.js` の楽天画像中継サーバー
（`https://rakuten-image-proxy.shodai121ueda.workers.dev`）を使い、**JAN完全一致**の
画像だけを表示します。見つからない場合は似た商品の画像で補いません。
データを差し替えるときは、同じ11要素の配列のファイルを `data/` に足し、
`jan-database.js` の `PARTS` と `sw.js` のキャッシュ一覧に加えるだけで件数が増えます
（`tests/build.test.js` が data/ の全ファイルを両方から参照しているか検査します）。

## マウント判定

`mount.js` は商品名・シリーズ名からマウントを推定します（決め手が無ければ空のまま）。

- キヤノン: RF / RF-S / EF / EF-S / EF-M
- ニコン: Z / F、ソニー: E（FE）、富士フイルム: X / G（GFX）
- パナソニック・シグマ: L、パナソニック・OM SYSTEM・オリンパス: マイクロフォーサーズ
- ペンタックス: K
- サードパーティの「[ソニーE用]」「[キヤノンRF用]」「[ニコンZ用]」「[フジフイルム用]」も読む
- Blackmagic（PYXIS 6K＝L、Pocket Cinema Camera 6K＝EF、4K＝マイクロフォーサーズ）、
  ライカSL＝L、ライカM・ハッセルブラッド＝その他（選択肢に無い規格）

ボディとレンズの相性は `mountMatch`（RFとRF-Sは同じ、EF-SボディにはEFレンズも付く、
EFボディにEF-Sレンズは付かない）。デッキの詳細が「OK／アダプター／未設定」で出します。

## テスト

`npm test` で 131 件。主な範囲:

- `core.test.js` — 機材の生成・総額・カテゴリ集計・金額マスク・JAN正規化・検索の揺れ・
  状態の補正・バックアップの往復・まとめる復元・CSV・localStorage 保存
- `deck.test.js` — デッキ作成・数量・合計金額・所持超過・消えた機材・チェックとリセット・
  名前変更・複製・機材削除の連動
- `jan.test.js` — 25,173件のJAN妥当性と重複・JANなし商品の収録／キー照合／検索／機材追加・
  メーカー空→その他・シリーズ空のまとめ・完全一致照合・価格の引き継ぎ・検索文字列のキャッシュ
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
