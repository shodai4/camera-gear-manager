import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, root), 'utf8');

/** styles.css から「セレクタ名 { ... }」の中身を取り出す（最初の1つ） */
function cssBlock(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return '';
  const end = css.indexOf('}', start);
  return css.slice(start + selector.length + 3, end);
}

test('シートは広告バナーとセーフエリアの上に置く（下が見切れない）', () => {
  const css = read('styles.css');
  const sheet = cssBlock(css, '.sheet');
  assert.match(sheet, /bottom:\s*calc\(var\(--ad-h\) \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(sheet, /max-height:\s*calc\(88vh - var\(--ad-h\) - env\(safe-area-inset-bottom\)\)/);
  // 旧: bottom: 0 / max-height: 88vh（広告の裏に潜り込んでいた）
  assert.doesNotMatch(sheet, /bottom:\s*0;/);
  assert.doesNotMatch(sheet, /max-height:\s*\d+vh;/);
});

test('背の高いシートは最小の高さを持ち、低く開いて潰れない', () => {
  const css = read('styles.css');
  const tall = cssBlock(css, '.sheet-tall');
  assert.match(tall, /max-height:\s*calc\(93vh - var\(--ad-h\) - env\(safe-area-inset-bottom\)\)/);
  assert.match(tall, /min-height:\s*calc\(64vh - var\(--ad-h\) - env\(safe-area-inset-bottom\)\)/);
});

test('シートの中身は高さを譲ってスクロールできる（min-height: 0）', () => {
  const css = read('styles.css');
  const body = cssBlock(css, '.sheet .sheet-body');
  assert.match(body, /overflow-y:\s*auto/);
  assert.match(body, /min-height:\s*0/);
  assert.match(body, /flex:\s*1 1 auto/);
  assert.match(body, /-webkit-overflow-scrolling:\s*touch/);
});

test('商品の詳細シートは必要な受け皿を持つ', () => {
  const html = read('index.html');
  assert.match(html, /<div class="sheet" id="sheetProduct"/);
  for (const id of ['productName', 'productMeta', 'productQuery', 'productLinks', 'btnProductAdd']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} がありません`);
  }
  assert.match(html, /data-close="sheetProduct"/);
  assert.match(html, /class="shoplinks" id="productLinks"/);
});

test('デッキの機材選びシートは一覧の受け皿を持つ', () => {
  const html = read('index.html');
  const start = html.indexOf('id="sheetPicker"');
  assert.ok(start > 0);
  const block = html.slice(start, html.indexOf('</div>\n</div>', start));
  assert.match(block, /class="picker-search"/);
  assert.match(block, /class="sheet-body" id="pickerList"/);
});

test('カタログの行はタップで商品の詳細を開く（＋は機材に追加のまま）', () => {
  const app = read('app.js');
  const row = app.slice(app.indexOf('function catalogItemRow'), app.indexOf('function renderCatalog'));
  // JANが無い商品もあるので、行の識別は catalogKey（JAN または nojan:メーカー:型番）
  assert.match(row, /dataset: \{ key, jan: entry\.jan, action: 'product' \}/);
  assert.match(row, /dataset: \{ action: 'add', key, jan: entry\.jan \}/);
  // カタログタブと検索タブのどちらでも同じように開く
  for (const root of ["$('#catTree')", "$('#searchResults')"]) {
    const start = app.indexOf(`${root}.addEventListener('click'`);
    const handler = app.slice(start, app.indexOf('});', start));
    assert.match(handler, /closest\('\.catitem\[data-key\]'\)/, `${root} が商品の行を拾っていません`);
    assert.match(handler, /openProductSheet\(product\.dataset\.key\)/, `${root} が詳細を開いていません`);
  }
});

test('詳細シートの「機材に追加」は商品を在庫へ入れ、シートを閉じる', () => {
  const app = read('app.js');
  const start = app.indexOf("$('#btnProductAdd').addEventListener");
  assert.ok(start > 0);
  const handler = app.slice(start, app.indexOf('});', start));
  assert.match(handler, /addCatalogToStock\(productKey\)/);
  assert.match(handler, /closeSheet\('sheetProduct'\)/);
});

test('商品の詳細は入力をそのまま流し込まない（textContent で組む）', () => {
  const app = read('app.js');
  const start = app.indexOf('function renderProductSheet');
  const fn = app.slice(start, app.indexOf('function renderCatalog'));
  assert.match(fn, /textContent = entry\.name/);
  assert.doesNotMatch(fn, /innerHTML/);
});

test('shops.js は公開ファイルとして www/ に配られる', () => {
  const build = read('scripts/build.mjs');
  assert.match(build, /'shops\.js'/);
  assert.match(build, /'mount\.js'/);
  const app = read('app.js');
  assert.match(app, /from '\.\/shops\.js'/);
  assert.match(app, /from '\.\/mount\.js'/);
  const sw = read('sw.js');
  assert.ok(sw.includes('./mount.js') && sw.includes('./shops.js'));
});

test('機材の追加・編集にはマウントの選択肢がある', () => {
  const html = read('index.html');
  assert.match(html, /id="mountField"/);
  assert.match(html, /<label for="fMount">マウント<\/label><select id="fMount"><\/select>/);
  const app = read('app.js');
  assert.match(app, /mountSelectOptions\(\)/);
  assert.match(app, /function syncMountField/);
  // ボディとレンズのときだけ出す
  assert.match(app, /field\.hidden = !\(name === 'ボディ' \|\| name === 'レンズ'\)/);
  // 保存にマウントが入る
  assert.match(app, /mount: mountable \? \$\('#fMount'\)\.value : ''/);
});

test('デッキの詳細にマウント照合・構成メモの受け皿がある', () => {
  const html = read('index.html');
  assert.match(html, /id="deckMountNote"/);
  assert.match(html, /<label for="deckMemo">構成メモ<\/label>/);
  assert.match(html, /<textarea id="deckMemo"/);
});

test('デッキの詳細はボディとレンズの相性を出し、レンズにはバッジを付ける', () => {
  const app = read('app.js');
  const start = app.indexOf('function renderDeckDetail');
  const fn = app.slice(start, app.indexOf('function updateDeck', start));
  assert.match(fn, /deckMountAdvice\(/);
  assert.match(fn, /mountAdviceText\(advice\)/);
  assert.match(fn, /lensMountStatus\(item, advice\)\.status/);
  assert.match(fn, /class: `mounttag \$\{status\}`/);
  // メモは入力中に上書きしない
  assert.match(fn, /memoField\.value !== \(deck\.memo \|\| ''\)/);
});

test('構成メモはデッキと一緒に保存される', () => {
  const app = read('app.js');
  const start = app.indexOf("$('#deckMemo').addEventListener('input'");
  assert.ok(start > 0);
  const around = app.slice(Math.max(0, start - 700), start);
  assert.match(around, /replaceDeck\(\{ \.\.\.deck, memo: text/);
  assert.match(around, /save\(\)/);
});
