import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildWebDir, WEB_ASSETS } from '../scripts/build.mjs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');

const EMOJI = /\p{Extended_Pictographic}/u;

test('www/ へ公開ファイルをすべてコピーできる（欠けなし）', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cameriko-build-'));
  const { copied, missing } = buildWebDir({ outDir: out });
  assert.deepEqual(missing, []);
  assert.ok(copied.includes('index.html'));
  assert.ok(copied.includes('app.js'));
  assert.ok(copied.includes('core.js'));
  assert.ok(copied.includes('deck.js'));
  assert.ok(copied.includes('data/jan-part-1a.js'));
  assert.ok(copied.includes('data/jan-part-1b.js'));
  assert.ok(copied.includes('data/jan-part-2.js'));
  assert.ok(copied.includes('vendor/html5-qrcode.min.js'));
  assert.ok(fs.existsSync(path.join(out, 'index.html')));
  assert.ok(fs.existsSync(path.join(out, 'deck.js')));
  assert.ok(fs.existsSync(path.join(out, 'data', 'jan-part-1a.js')));
  assert.ok(fs.existsSync(path.join(out, 'data', 'jan-part-2.js')));
  for (const asset of WEB_ASSETS) assert.ok(fs.existsSync(new URL(asset, root)), `${asset} がありません`);
  fs.rmSync(out, { recursive: true, force: true });
});

test('公開ページはカメリコ用の文言・リンクになっている', () => {
  const html = read('index.html');
  assert.match(html, /<html lang="ja">/);
  assert.match(html, /<title>カメリコ〜カメラ機材を管理するアプリ〜<\/title>/);
  assert.match(html, /name="description" content="カメラ機材/);
  assert.match(html, /manifest\.webmanifest/);
  assert.match(html, /href="privacy\.html"/);
  assert.match(html, /href="terms\.html"/);
  assert.match(html, /href="support\.html"/);
  assert.match(html, /rel="apple-touch-icon"/);
});

test('下部タブは5つで、デッキが2番目にある', () => {
  const html = read('index.html');
  const tabs = [...html.matchAll(/data-tab="([a-z]+)"/g)].map((match) => match[1]);
  assert.deepEqual(tabs, ['stock', 'decks', 'catalog', 'search', 'settings']);
  assert.match(html, /<span>機材<\/span>/);
  assert.match(html, /<span>デッキ<\/span>/);
  assert.match(html, /<span>カタログ<\/span>/);
  assert.match(html, /<span>検索<\/span>/);
  assert.match(html, /<span>設定<\/span>/);
});

test('総額・デッキのチェックリスト・カタログ・設定の受け皿がある', () => {
  const html = read('index.html');
  for (const id of [
    'totalValue', 'totalPoints', 'btnMask', 'folderBar', 'itemList', 'needCount',
    'deckList', 'deckCount', 'deckSummary', 'deckProgress', 'deckProgressLabel', 'btnDeckReset',
    'deckRows', 'btnDeckAdd', 'pickerList', 'catTree', 'catQ', 'searchQ', 'janInput',
    'btnLookup', 'btnScan', 'setValue', 'setPoints', 'catBars', 'themeChips', 'setMask',
    'btnExport', 'btnImport', 'btnCsv', 'icloudState', 'guideList', 'btnSamples',
    'sheetLegal', 'legalBody',
  ]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} がありません`);
  }
  for (const file of ['privacy.html', 'terms.html', 'support.html']) {
    assert.match(html, new RegExp(`data-legal="${file}"`), `${file} のアプリ内リンクがありません`);
  }
});

test('UI に絵文字を使っていない（アイコンはSVG）', () => {
  for (const file of ['index.html', 'app.js', 'core.js', 'deck.js', 'styles.css']) {
    const text = read(file);
    const found = text.match(EMOJI);
    assert.equal(found, null, `${file} に絵文字らしき文字: ${found && found[0]}`);
  }
});

test('アトリコ（画材アプリ）の文言や識別子が残っていない', () => {
  for (const file of ['index.html', 'app.js', 'core.js', 'deck.js', 'styles.css', 'manifest.webmanifest', 'sw.js', 'capacitor.config.json', 'privacy.html', 'terms.html', 'support.html']) {
    const text = read(file);
    assert.equal(text.includes('アトリコ'), false, `${file} にアトリコ`);
    assert.equal(text.includes('画材'), false, `${file} に画材`);
    assert.equal(text.includes('art-supply'), false, `${file} に art-supply`);
  }
});

test('見た目はアイボリー基調・ダーク対応・下部タブ', () => {
  const css = read('styles.css');
  assert.match(css, /--bg: #f1efe9/);
  assert.match(css, /--card: #faf8f3/);
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(css, /--tabbar-h: 58px/);
  assert.doesNotMatch(css, /background:\s*#fff\s*;/);
  assert.match(css, /\.tabbar \{/);
  assert.match(css, /\.fab/);
});

test('Service Worker は cameriko-v4 で、主要ファイルをキャッシュする', () => {
  const sw = read('sw.js');
  assert.match(sw, /const CACHE = 'cameriko-v4'/);
  for (const file of ['index.html', 'app.js', 'core.js', 'deck.js', 'shops.js', 'data/jan-part-1a.js', 'data/jan-part-2.js', 'vendor/html5-qrcode.min.js']) {
    assert.ok(sw.includes(`./${file}`), `${file} がキャッシュ一覧にありません`);
  }
});

// データファイルを増やしたら、Service Worker のキャッシュ一覧と jan-database.js の PARTS の
// 両方に漏れなく入っているか（オフラインでカタログが欠けないか）を実際のファイル一覧と突き合わせる
test('data/ の パートはすべて jan-database.js と sw.js から参照されている', () => {
  const dataFiles = fs.readdirSync(new URL('../data/', import.meta.url)).filter((f) => f.endsWith('.js')).sort();
  assert.ok(dataFiles.length >= 9, `${dataFiles.length} ファイル`);
  const db = read('jan-database.js');
  const sw = read('sw.js');
  for (const file of dataFiles) {
    assert.ok(db.includes(`./data/${file}`), `jan-database.js が ${file} を読み込んでいません`);
    assert.ok(sw.includes(`./data/${file}`), `sw.js のキャッシュ一覧に ${file} がありません`);
  }
});

test('PWA マニフェストはカメリコの名前と色', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.short_name, 'カメリコ');
  assert.match(manifest.name, /カメリコ〜カメラ機材/);
  assert.equal(manifest.background_color, '#f1efe9');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512'));
});

test('法務・サポートページは端末内保存と通信の範囲を書いている', () => {
  const privacy = read('privacy.html');
  assert.match(privacy, /プライバシーポリシー/);
  assert.match(privacy, /端末内/);
  assert.match(privacy, /バーコード/);
  assert.match(privacy, /JAN/);
  assert.match(privacy, /AdMob/);
  assert.match(privacy, /iCloud/);
  assert.match(privacy, /shodai121ueda\+cameriko@gmail\.com/);
  const terms = read('terms.html');
  assert.match(terms, /利用規約/);
  assert.match(terms, /アフィリエイト/);
  const support = read('support.html');
  assert.match(support, /よくある質問/);
  assert.match(support, /バックアップ/);
});

test('ビルドは前回の data/*.js が残っていても消す（古いパートを同梱しない）', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'cameriko-build-stale-'));
  const stale = path.join(out, 'data', 'jan-part-0.js');
  fs.mkdirSync(path.dirname(stale), { recursive: true });
  fs.writeFileSync(stale, 'export const RAW = [];\n');
  const { missing } = buildWebDir({ outDir: out });
  assert.deepEqual(missing, []);
  assert.equal(fs.existsSync(stale), false, '古い data/jan-part-0.js が残っています');
  assert.ok(fs.existsSync(path.join(out, 'data', 'jan-part-1a.js')));
  fs.rmSync(out, { recursive: true, force: true });
});
