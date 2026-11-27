// カメリコ 画面（Vanilla JS）。データの計算は core.js / deck.js に任せ、ここは表示と操作だけ。
import {
  CATEGORIES, DECK_PRESETS, FAVORITE_FOLDER_ID, SORT_MODES,
  blankState, categoryIcon, categoryName, clampQty, classifyJAN, createItem, createStore,
  exportState, filterItems, folderLabel, formatCount, formatMoney, importState, itemValue,
  mergeStates, needList, normalizeJAN, normalizeState, stateToCSV, stockSummary,
  categoryTotals, barPercents, uid,
} from './core.js';
import {
  addEntry, createDeck, deckProgressLabel, deckRows, deckStateNote, deckSummary,
  duplicateDeck, nextDeckName, removeEntry, removeItemFromDecks, renameDeck, resetChecks,
  setEntryQty, toggleChecked,
} from './deck.js';
import {
  CATALOG_PROVISIONAL, JAN_DICTIONARY, catalogCount, catalogKey, catalogToItem, catalogTree,
  countOwned, findCatalogEntry, lookupJAN, searchCatalog, warmSearchCache,
} from './jan-database.js';
import {
  compressImageFile, deletePhoto, fetchProductImageInfo, getPhoto, listPhotos, putPhoto,
} from './images.js';
import {
  canChooseFacing, chooseScanStrategy, facingConstraints, facingLabel, isNativeShell,
  loadVendorScanner, nativeScanOptions, nativeScannerPlugin, normalizeFacing,
  scannerFacingConfig, toggleFacing, vendorScannerOptions, vendorStartConfig,
} from './scanner.js';
import {
  SYNC_DEBOUNCE_MS, cloudBackupText, cloudStatus, cloudStatusText, decideStartup, icloudPlugin,
  parseCloudBackup, readCloud, writeCloud,
} from './icloud.js';
import { setupAdBanner } from './admob.js';
import { describeSearchQuery, productMetaRows, shopSearchLinks } from './shops.js';
import { exportFailureMessage, exportFile } from './export-file.js';
import { buildSamples } from './samples.js';
import {
  deckMountAdvice, inferMount, lensMountStatus, mountAdviceText, mountSelectOptions, mountShort,
} from './mount.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const store = createStore();
let state = blankState();
let photoUrls = new Map();

const ui = {
  tab: 'stock',
  folderId: '',
  need: false,
  fav: false,
  q: '',
  catQ: '',
  searchQ: '',
  editingId: null,
  rowMenuId: '',
  deckId: '',
  deckSheetMode: 'create',
  deckSheetId: '',
  pickerDeckId: '',
  pickerQ: '',
  presetId: '',
  sortOpen: false,
  folderEditMode: 'create',
  folderEditId: '',
  chooseDeckItemId: '',
  openMakers: new Set(),
  openSeries: new Set(),
  seriesShown: new Map(),
  pendingPhoto: null,
  removePhoto: false,
  facing: 'environment',
};

let icloud = { plugin: null, available: false, pending: null, savedAt: '', pushTimer: null };
let scan = { stop: null, detectorTimer: null, html5: null, stream: null, native: null };
let toastTimer = null;

/** カタログのシリーズで、最初に見せる件数と「もっと見る」の増分 */
const SERIES_PAGE = 60;
const SERIES_STEP = 100;

/* ---------------- 小さな道具 ---------------- */

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value);
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(3)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
function icon(name, cls = 'ic') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
}

function money(value) {
  return formatMoney(value, { masked: state.settings.maskAmounts });
}

function toast(message) {
  const node = $('#toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('on'), 2400);
}

function save({ touch = true } = {}) {
  if (touch) state.updatedAt = new Date().toISOString();
  state = store.save(state);
  scheduleCloudPush();
}

function isOn(id) {
  const sheet = document.getElementById(id);
  return Boolean(sheet && sheet.classList.contains('on'));
}

/* ---------------- シート ---------------- */

const sheetStack = [];

function openSheet(id) {
  const sheet = document.getElementById(id);
  if (!sheet) return;
  if (!sheetStack.includes(id)) sheetStack.push(id);
  sheet.style.zIndex = String(43 + sheetStack.length);
  sheet.classList.add('on');
  $('#mask').classList.add('on');
}

function closeSheet(id) {
  const sheet = document.getElementById(id);
  if (sheet) {
    sheet.classList.remove('on');
    sheet.style.zIndex = '';
  }
  if (id === 'sheetScan') stopScan();
  const index = sheetStack.lastIndexOf(id);
  if (index >= 0) sheetStack.splice(index, 1);
  if (!sheetStack.length) $('#mask').classList.remove('on');
}

function closeTopSheet() {
  const id = sheetStack[sheetStack.length - 1];
  if (id) closeSheet(id);
}

/* ---------------- テーマ ---------------- */

function applyTheme() {
  const theme = state.settings.theme;
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = theme === 'dark' || (theme !== 'light' && prefersDark);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0f141a' : '#f1efe9');
  try {
    localStorage.setItem('camera-gear-manager/theme', theme);
  } catch {
    /* 保存できなくても表示は変わる */
  }
}

/* ---------------- タブ ---------------- */

const TABS = ['stock', 'decks', 'catalog', 'search', 'settings'];

function setTab(tab) {
  if (!TABS.includes(tab)) return;
  ui.tab = tab;
  for (const name of TABS) {
    const section = document.getElementById(`view-${name}`);
    if (section) section.hidden = name !== tab;
  }
  for (const button of $$('#tabbar button')) {
    button.setAttribute('aria-selected', button.dataset.tab === tab ? 'true' : 'false');
  }
  const showScan = tab === 'stock';
  const showAdd = tab === 'stock' || tab === 'decks';
  $('#btnScan').hidden = !showScan;
  $('#btnAdd').hidden = !showAdd;
  $('#btnAdd').setAttribute('aria-label', tab === 'decks' ? 'デッキを作る' : '機材を追加');
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (tab === 'settings') renderSettings();
  if (tab === 'search') renderSearch();
  if (tab === 'catalog') renderCatalog();
}

/* ---------------- 写真の読み込み ---------------- */

async function loadPhotos() {
  try {
    const rows = await listPhotos();
    const next = new Map();
    for (const row of rows) {
      if (row?.blob) next.set(row.id, URL.createObjectURL(row.blob));
    }
    for (const [id, url] of photoUrls) if (!next.has(id)) URL.revokeObjectURL(url);
    photoUrls = next;
  } catch {
    photoUrls = new Map();
  }
}

/* ---------------- 機材タブ ---------------- */

function thumbFor(item, cls = 'row-thumb') {
  const wrap = h('div', { class: cls });
  const photo = photoUrls.get(item.id);
  if (photo) {
    wrap.append(h('img', { src: photo, alt: '' }));
    return wrap;
  }
  if (item.imageUrl) {
    const img = h('img', { src: item.imageUrl, alt: '', loading: 'lazy' });
    img.addEventListener('error', () => {
      img.remove();
      wrap.append(icon(categoryIcon(item.category)));
    });
    wrap.append(img);
    return wrap;
  }
  wrap.append(icon(categoryIcon(item.category)));
  return wrap;
}

function itemRow(item) {
  const row = h('div', {
    class: 'row', role: 'button', tabindex: '0', dataset: { id: item.id, action: 'edit' },
  });
  row.append(thumbFor(item));
  const main = h('div', { class: 'row-main' });
  const name = h('div', { class: 'row-name' });
  if (item.favorite) {
    const star = icon('star-solid');
    star.style.color = '#c98a12';
    star.style.display = 'inline-block';
    star.style.width = '12px';
    star.style.height = '12px';
    star.style.verticalAlign = '-1px';
    star.style.marginRight = '4px';
    name.append(star);
  }
  name.append(document.createTextNode(item.name));
  main.append(name);
  const sub = [item.maker, item.model].filter(Boolean).join(' ・ ');
  main.append(h('div', { class: 'row-sub', text: sub || folderLabel(state.folders, item.folderId) }));
  const tags = h('div', { class: 'tags' });
  tags.append(h('span', { class: 'tag', text: categoryName(item.category) }));
  if (item.mount) tags.append(h('span', { class: 'tag mount', text: mountShort(item.mount) }));
  if (item.need) tags.append(h('span', { class: 'tag need', text: '買うもの' }));
  if (sub) tags.append(h('span', { class: 'tag', text: folderLabel(state.folders, item.folderId) }));
  main.append(tags);
  row.append(main);
  const side = h('div', { class: 'row-side' });
  side.append(h('span', { class: 'row-price', text: item.price ? money(itemValue(item)) : '価格なし' }));
  side.append(h('span', { class: 'row-qty', text: `× ${item.qty}` }));
  row.append(side);
  const more = h('button', { class: 'row-go', type: 'button', 'aria-label': 'メニュー', dataset: { action: 'menu' } });
  more.append(icon('more'));
  row.append(more);
  attachLongPress(row, () => openRowMenu(item.id));
  return row;
}

function attachLongPress(node, onLong) {
  let timer = null;
  const start = () => {
    clearTimeout(timer);
    timer = setTimeout(onLong, 520);
  };
  const cancel = () => clearTimeout(timer);
  node.addEventListener('pointerdown', start);
  node.addEventListener('pointerup', cancel);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('pointermove', cancel);
  node.addEventListener('pointerleave', cancel);
}

function renderStock() {
  const summary = stockSummary(state.items);
  $('#totalValue').textContent = money(summary.value);
  $('#totalPoints').textContent = formatCount(summary.qty);
  $('#totalKinds').textContent = `${summary.kinds}種類`;
  const masked = state.settings.maskAmounts;
  const maskBtn = $('#btnMask');
  maskBtn.setAttribute('aria-pressed', masked ? 'true' : 'false');
  maskBtn.setAttribute('aria-label', masked ? '金額を表示する' : '金額を隠す');
  maskBtn.replaceChildren(icon(masked ? 'eye-off' : 'eye'));

  const need = needList(state.items);
  $('#needCount').textContent = String(need.length);
  $('#chipNeed').setAttribute('aria-pressed', ui.need ? 'true' : 'false');
  $('#chipFav').setAttribute('aria-pressed', ui.fav ? 'true' : 'false');
  $('#sortLabel').textContent = SORT_MODES.find((mode) => mode.id === state.settings.sort)?.name || '更新順';
  $('#hdrNote').textContent = `${formatCount(summary.qty)}`;

  // 保管場所のチップ
  const bar = $('#folderBar');
  bar.replaceChildren();
  const counts = new Map();
  for (const item of state.items) counts.set(item.folderId, (counts.get(item.folderId) || 0) + 1);
  const favCount = state.items.filter((item) => item.favorite).length;
  const addChip = (id, label, count) => {
    const chip = h('button', {
      type: 'button', class: 'fchip', role: 'tab', 'aria-pressed': ui.folderId === id ? 'true' : 'false',
      dataset: { folder: id },
    });
    chip.append(document.createTextNode(label));
    chip.append(h('b', { text: String(count) }));
    bar.append(chip);
  };
  addChip('', 'すべて', state.items.length);
  if (favCount) addChip(FAVORITE_FOLDER_ID, 'お気に入り', favCount);
  for (const folder of state.folders) {
    addChip(folder.id, folder.name, counts.get(folder.id) || 0);
  }
  const manage = h('button', { type: 'button', class: 'fchip', id: 'btnManageFolders', 'aria-label': '保管場所を管理' });
  manage.append(icon('folder'));
  manage.append(document.createTextNode('編集'));
  bar.append(manage);

  // 一覧
  const q = ui.q;
  const list = filterItems(state.items, {
    folderId: ui.folderId, q, need: ui.need, favorite: ui.fav, sort: state.settings.sort,
  });
  const title = ui.need
    ? '買うもの'
    : ui.fav
      ? 'お気に入り'
      : ui.folderId
        ? folderLabel(state.folders, ui.folderId)
        : 'すべての機材';
  $('#stockTitle').textContent = q ? `検索：${q}` : title;
  $('#stockCount').textContent = String(list.length);

  const box = $('#itemList');
  box.replaceChildren();
  for (const item of list) box.append(itemRow(item));

  const empty = $('#stockEmpty');
  empty.hidden = list.length > 0;
  if (!list.length) {
    $('#stockEmptyText').textContent = state.items.length === 0
      ? '機材がまだありません'
      : '条件に合う機材がありません';
  }
}

/* ---------------- デッキタブ ---------------- */

function deckCard(deck) {
  const summary = deckSummary(deck, state.items);
  const card = h('div', { class: 'deckcard', role: 'button', tabindex: '0', dataset: { id: deck.id } });
  const head = h('div', { class: 'deck-head' });
  head.append(h('div', { class: 'deck-name', text: deck.name }));
  const menu = h('button', { class: 'deck-menu', type: 'button', 'aria-label': 'デッキのメニュー', dataset: { action: 'deck-menu' } });
  menu.append(icon('more'));
  head.append(menu);
  card.append(head);
  const meta = h('div', { class: 'deck-meta' });
  meta.append(h('span', { text: formatCount(summary.points) }));
  meta.append(h('span', { class: 'money', text: `合計 ${money(summary.value)}` }));
  card.append(meta);
  const note = deckStateNote(deck, state.items);
  if (note) card.append(h('div', { class: 'deck-state', text: note }));
  const progress = h('div', { class: `progress${summary.complete ? ' done' : ''}` });
  progress.append(h('i', { style: { width: `${summary.progress}%` } }));
  card.append(progress);
  card.append(h('div', {
    class: `deck-progress-label${summary.complete ? ' done' : ''}`,
    text: deckProgressLabel(deck, state.items),
  }));
  return card;
}

function renderDecks() {
  $('#deckCount').textContent = String(state.decks.length);
  const list = $('#deckList');
  list.replaceChildren();
  const wrap = h('div', { class: 'decklist' });
  for (const deck of state.decks) wrap.append(deckCard(deck));
  list.append(wrap);
  $('#deckEmpty').hidden = state.decks.length > 0;
}

/* ---------------- カタログタブ ---------------- */

function catalogItemRow(entry) {
  // 行そのものをタップすると商品の詳細（通販リンク付き）が開く。＋は機材に追加。
  // JANが無い商品もあるので、行の識別は catalogKey（JAN または nojan:メーカー:型番）。
  const key = catalogKey(entry);
  const row = h('div', {
    class: 'catitem', role: 'button', tabindex: '0', dataset: { key, jan: entry.jan, action: 'product' },
  });
  const name = h('div', { class: 'cname' });
  name.append(h('b', { text: entry.name }));
  const sub = [entry.model, entry.spec, entry.size].filter(Boolean).join(' ・ ') || entry.jan || entry.series;
  name.append(h('span', { text: sub }));
  row.append(name);
  if (entry.price) row.append(h('span', { class: 'cprice', text: money(entry.price) }));
  const add = h('button', {
    class: 'addbtn', type: 'button', 'aria-label': `${entry.name}を機材に追加`, dataset: { action: 'add', key, jan: entry.jan },
  });
  add.append(icon('plus'));
  row.append(add);
  return row;
}

/* ---------------- 商品の詳細シート ---------------- */

let productKey = '';

function openProductSheet(key) {
  const entry = findCatalogEntry(key, JAN_DICTIONARY);
  if (!entry) {
    toast('カタログにありません');
    return;
  }
  productKey = catalogKey(entry);
  renderProductSheet(entry);
  openSheet('sheetProduct');
}

function renderProductSheet(entry) {
  $('#productName').textContent = entry.name;
  const meta = $('#productMeta');
  meta.replaceChildren();
  const rows = productMetaRows(entry);
  const mount = inferMount(entry);
  if (mount && (entry.category === 'ボディ' || entry.category === 'レンズ')) {
    rows.splice(Math.min(1, rows.length), 0, { label: 'マウント', value: mountShort(mount) });
  }
  for (const row of rows) {
    meta.append(h('div', { class: 'prow' },
      h('span', { class: 'plabel', text: row.label }),
      h('span', { class: 'pvalue', text: row.value })));
  }
  if (entry.price) {
    meta.append(h('div', { class: 'prow' },
      h('span', { class: 'plabel', text: '参考価格' }),
      h('span', { class: 'pvalue', text: money(entry.price) })));
  }
  const owned = countOwned(entry, state.items);
  if (owned) {
    meta.append(h('div', { class: 'prow' },
      h('span', { class: 'plabel', text: '持っている' }),
      h('span', { class: 'pvalue', text: formatCount(owned) })));
  }
  $('#productQuery').textContent = describeSearchQuery(entry);
  const links = $('#productLinks');
  links.replaceChildren();
  for (const link of shopSearchLinks(entry)) {
    // target="_blank" はアプリ内ではシステムのブラウザ（Safari）で開く
    links.append(h('a', {
      class: 'shoplink', href: link.url, target: '_blank', rel: 'noopener noreferrer',
      dataset: { shop: link.id }, text: link.label,
    }));
  }
  $('#btnProductAdd').dataset.key = catalogKey(entry);
  $('#btnProductAdd').dataset.jan = entry.jan;
}

function renderCatalog() {
  const scrollY = window.scrollY || 0;
  const keepScroll = () => requestAnimationFrame(() => {
    if ((window.scrollY || 0) !== scrollY) window.scrollTo({ top: scrollY, behavior: 'auto' });
  });
  const q = ui.catQ.trim();
  $('#catNote').textContent = CATALOG_PROVISIONAL
    ? '内蔵カタログは仮データです（実データに差し替えできます）'
    : '';
  $('#catNote').hidden = !CATALOG_PROVISIONAL;

  const box = $('#catTree');
  box.replaceChildren();

  if (q) {
    const results = searchCatalog(JAN_DICTIONARY, q, { limit: 60 });
    $('#catHeadTitle').textContent = '検索結果';
    $('#catCount').textContent = String(results.length);
    $('#catToggleAll').hidden = true;
    const group = h('div', { class: 'tree' });
    if (!results.length) {
      group.append(h('div', { class: 'result-empty', text: '見つかりませんでした' }));
    } else {
      const node = h('div', { class: 'tnode open' });
      const head = h('div', { class: 'thead' });
      head.append(h('span', { class: 'tname', text: `「${q}」` }));
      node.append(head);
      const series = h('div', { class: 'tseries' });
      for (const entry of results) {
        const snode = h('div', { class: 'snode open' });
        snode.append(catalogItemRow(entry));
        series.append(snode);
      }
      node.append(series);
      group.append(node);
    }
    box.append(group);
    keepScroll();
    return;
  }

  const tree = catalogTree(JAN_DICTIONARY);
  $('#catHeadTitle').textContent = 'メーカー';
  $('#catCount').textContent = String(catalogCount(JAN_DICTIONARY));
  $('#catToggleAll').hidden = tree.length === 0;
  $('#catToggleAll').textContent = ui.openMakers.size ? 'すべて閉じる' : 'すべて開く';
  const group = h('div', { class: 'tree' });
  for (const maker of tree) {
    const open = ui.openMakers.has(maker.name);
    const node = h('div', { class: `tnode${open ? ' open' : ''}` });
    const head = h('button', { class: 'thead', type: 'button', dataset: { maker: maker.name } });
    head.append(icon('chevron', 'chev'));
    head.append(h('span', { class: 'tname', text: maker.name }));
    head.append(h('span', { class: 'tcount', text: String(maker.count) }));
    node.append(head);
    const seriesBox = h('div', { class: 'tseries' });
    // 閉じているメーカーの中身（シリーズと商品）は作らない。
    // 2.5万件・1,200メーカーになると、毎回すべて組み立てると重いので、開いたときだけ作る。
    if (!open) {
      node.append(seriesBox);
      group.append(node);
      continue;
    }
    for (const series of maker.series) {
      const key = `${maker.name}\u0000${series.name}`;
      const snode = h('div', { class: `snode${ui.openSeries.has(key) ? ' open' : ''}` });
      const shead = h('button', { class: 'shead', type: 'button', dataset: { maker: maker.name, series: series.name } });
      shead.append(icon('chevron', 'chev'));
      shead.append(h('span', { class: 'sname', text: series.name }));
      shead.append(h('span', { class: 'scount', text: String(series.count) }));
      snode.append(shead);
      const items = h('div', { class: 'sitems' });
      const shown = ui.seriesShown.get(key) || SERIES_PAGE;
      const visible = series.items.slice(0, shown);
      for (const entry of visible) items.append(catalogItemRow(entry));
      if (series.items.length > visible.length) {
        const more = h('button', {
          type: 'button', class: 'allbtn morebtn',
          dataset: { moreMaker: maker.name, moreSeries: series.name },
          text: `残り${series.items.length - visible.length}件を見る`,
        });
        items.append(more);
      }
      snode.append(items);
      seriesBox.append(snode);
    }
    node.append(seriesBox);
    group.append(node);
  }
  if (!tree.length) group.append(h('div', { class: 'result-empty', text: 'カタログが空です' }));
  box.append(group);
  // 開閉のたびに先頭へ戻らないよう、いまのスクロール位置を保つ
  keepScroll();
}

/* ---------------- 検索タブ ---------------- */

function addCatalogToStock(key, { quiet = false } = {}) {
  const entry = findCatalogEntry(key, JAN_DICTIONARY);
  if (!entry) {
    toast('カタログにありません');
    return null;
  }
  const folderId = ui.folderId && ui.folderId !== FAVORITE_FOLDER_ID
    ? ui.folderId
    : (state.folders[0]?.id || 'dry-cabinet');
  const item = catalogToItem(entry, { folderId });
  state.items.unshift(item);
  save();
  renderStock();
  if (ui.tab === 'catalog') renderCatalog();
  if (ui.tab === 'search') renderSearch();
  if (!quiet) toast(`${item.name} を機材に追加しました`);
  return item;
}

function renderSearch() {
  const box = $('#searchResults');
  box.replaceChildren();
  const q = ui.searchQ.trim();
  if (!q) {
    box.append(h('div', { class: 'result-empty', text: '名前・メーカー・型番・JANで探せます' }));
    return;
  }
  const owned = filterItems(state.items, { q, sort: 'name' });
  const found = searchCatalog(JAN_DICTIONARY, q, { limit: 50 });

  const ownedGroup = h('div', { class: 'result-group' });
  ownedGroup.append(h('div', { class: 'sechead' }, icon('camera'), h('span', { text: '自分の機材' }), h('b', { text: String(owned.length) })));
  if (owned.length) {
    for (const item of owned) ownedGroup.append(itemRow(item));
  } else {
    ownedGroup.append(h('div', { class: 'result-empty', text: '持っている機材にはありません' }));
  }
  box.append(ownedGroup);

  const catGroup = h('div', { class: 'result-group' });
  catGroup.append(h('div', { class: 'sechead' }, icon('grid'), h('span', { text: 'カタログ' }), h('b', { text: String(found.length) })));
  if (found.length) {
    const node = h('div', { class: 'tree' });
    const tnode = h('div', { class: 'tnode open' });
    const series = h('div', { class: 'tseries' });
    for (const entry of found) {
      const snode = h('div', { class: 'snode open' });
      snode.append(catalogItemRow(entry));
      series.append(snode);
    }
    tnode.append(series);
    node.append(tnode);
    catGroup.append(node);
  } else {
    catGroup.append(h('div', { class: 'result-empty', text: 'カタログにありません' }));
  }
  box.append(catGroup);
}

/* ---------------- 設定タブ ---------------- */

function renderSettings() {
  const summary = stockSummary(state.items);
  $('#setValue').textContent = money(summary.value);
  $('#setPoints').textContent = formatCount(summary.qty);

  const rows = categoryTotals(state.items);
  const bars = $('#catBars');
  bars.replaceChildren();
  if (!rows.length) {
    $('#catNote2').textContent = '機材を追加すると、カテゴリ別の金額が出ます';
  } else {
    $('#catNote2').textContent = 'カテゴリ別の合計金額';
    const percents = barPercents(rows);
    rows.forEach((row, index) => {
      const bar = h('div', { class: 'barrow' });
      bar.append(h('span', { class: 'barlabel', text: row.name }));
      const track = h('div', { class: 'bartrack' });
      track.append(h('div', { class: 'barfill', style: { width: `${percents[index]}%` } }));
      bar.append(track);
      const value = h('span', { class: 'barvalue', text: money(row.value) });
      value.append(h('small', { text: `${formatCount(row.qty)}` }));
      bar.append(value);
      bars.append(bar);
    });
  }

  const chips = $('#themeChips');
  chips.replaceChildren();
  for (const [id, name] of [['auto', '自動'], ['light', 'ライト'], ['dark', 'ダーク']]) {
    const chip = h('button', {
      type: 'button', class: 'fchip', 'aria-pressed': state.settings.theme === id ? 'true' : 'false', dataset: { theme: id },
    }, name);
    chips.append(chip);
  }

  const mask = $('#setMask');
  mask.setAttribute('aria-checked', state.settings.maskAmounts ? 'true' : 'false');

  $('#dictInfo').textContent = `内蔵カタログ ${catalogCount(JAN_DICTIONARY)}件${CATALOG_PROVISIONAL ? '（仮データ）' : ''}`;
  updateIcloudUi();
}

function updateIcloudUi() {
  const node = $('#icloudState');
  if (!node) return;
  node.textContent = cloudStatusText({
    native: isNativeShell(),
    available: icloud.available,
    reason: icloud.reason || '',
    savedAt: icloud.savedAt,
    pending: Boolean(icloud.pending),
  });
  $('#btnIcloudRestore').hidden = !(icloud.available && icloud.pending);
}

/* ---------------- 機材の追加・編集 ---------------- */

function fillMakerOptions() {
  const list = $('#makerOptions');
  const names = new Set();
  for (const item of state.items) if (item.maker) names.add(item.maker);
  for (const entry of JAN_DICTIONARY) if (entry.maker) names.add(entry.maker);
  list.replaceChildren();
  for (const name of [...names].sort((a, b) => a.localeCompare(b, 'ja'))) {
    list.append(h('option', { value: name }));
  }
}

function fillFolderSelect(select, selected) {
  select.replaceChildren();
  for (const folder of state.folders) {
    select.append(h('option', { value: folder.id, text: folder.name }));
  }
  if (state.folders.some((folder) => folder.id === selected)) select.value = selected;
}

function setSheetTitle(id, textValue) {
  const title = document.getElementById(id);
  if (!title) return;
  const close = title.querySelector('.close');
  title.replaceChildren(document.createTextNode(textValue));
  if (close) title.append(close);
}

async function openItemSheet(id = null, preset = {}) {
  ui.editingId = id || null;
  ui.pendingPhoto = null;
  ui.removePhoto = false;
  const item = id ? state.items.find((row) => row.id === id) : null;
  const data = item || createItem(preset);

  setSheetTitle('itemTitle', item ? '機材を編集' : '機材を追加');
  $('#fName').value = data.name || '';
  $('#fMaker').value = data.maker || '';
  $('#fModel').value = data.model || '';
  $('#fCategory').replaceChildren();
  for (const category of CATEGORIES) $('#fCategory').append(h('option', { value: category.name, text: category.name }));
  $('#fCategory').value = categoryName(data.category);
  fillMountSelect(data.mount || inferMount({ ...data, category: categoryName(data.category) }));
  $('#fPrice').value = data.price ?? '';
  $('#fQty').value = String(data.qty ?? 1);
  const fallbackFolder = state.folders.some((folder) => folder.id === (data.folderId || ui.folderId))
    ? (data.folderId || ui.folderId)
    : state.folders[0]?.id;
  fillFolderSelect($('#fFolder'), fallbackFolder);
  $('#fJan').value = data.jan || '';
  $('#fSerial').value = data.serial || '';
  $('#fMemo').value = data.memo || '';
  $('#fImageUrl').value = data.imageUrl || '';
  $('#fFav').setAttribute('aria-pressed', data.favorite ? 'true' : 'false');
  $('#fNeed').setAttribute('aria-pressed', data.need ? 'true' : 'false');
  $('#btnDeleteItem').hidden = !item;
  $('#imageHint').textContent = 'JAN完全一致の画像だけ使います';
  fillMakerOptions();

  const preview = $('#photoPrev');
  preview.replaceChildren(h('span', { text: photoUrls.get(data.id) ? '' : '写真なし' }));
  if (photoUrls.get(data.id)) preview.append(h('img', { src: photoUrls.get(data.id), alt: '' }));
  else if (id) {
    const row = await getPhoto(id).catch(() => null);
    if (row?.blob) {
      const url = URL.createObjectURL(row.blob);
      preview.replaceChildren(h('img', { src: url, alt: '' }));
    }
  }
  $('#btnPhotoClear').hidden = !photoUrls.has(data.id) && !item;

  const badge = $('#moreBadge');
  const filled = [data.jan, data.serial, data.memo, data.imageUrl].filter(Boolean).length;
  badge.hidden = !filled;
  badge.textContent = filled ? `${filled}` : '';
  $('#itemMore').open = false;

  openSheet('sheetItem');
  if (ui.tab === 'search') setTimeout(() => $('#fName').focus(), 260);
}

function fillMountSelect(value = '') {
  const select = $('#fMount');
  if (!select) return;
  const current = value || select.value || '';
  select.replaceChildren();
  for (const option of mountSelectOptions()) {
    select.append(h('option', { value: option.id, text: option.label }));
  }
  select.value = current;
  syncMountField();
}

/** マウントはボディとレンズのときだけ出す（他のカテゴリでは隠す） */
function syncMountField() {
  const field = $('#mountField');
  if (!field) return;
  const name = $('#fCategory').value;
  field.hidden = !(name === 'ボディ' || name === 'レンズ');
}

function readItemForm() {
  const category = $('#fCategory').value;
  const mountable = category === 'ボディ' || category === 'レンズ';
  return {
    name: $('#fName').value.trim(),
    maker: $('#fMaker').value.trim(),
    category: $('#fCategory').value,
    model: $('#fModel').value.trim(),
    mount: mountable ? $('#fMount').value : '',
    price: $('#fPrice').value === '' ? null : Number($('#fPrice').value),
    qty: clampQty($('#fQty').value, 1),
    folderId: $('#fFolder').value,
    jan: normalizeJAN($('#fJan').value),
    serial: $('#fSerial').value.trim(),
    memo: $('#fMemo').value.trim(),
    imageUrl: $('#fImageUrl').value.trim(),
    favorite: $('#fFav').getAttribute('aria-pressed') === 'true',
    need: $('#fNeed').getAttribute('aria-pressed') === 'true',
  };
}

async function saveItemForm(event) {
  event.preventDefault();
  const data = readItemForm();
  if (!data.name) {
    toast('商品名を入れてください');
    $('#fName').focus();
    return;
  }
  if (data.jan && !/^\d{13}$/.test(data.jan)) {
    toast('JANは13桁で入れてください');
    return;
  }
  const now = new Date().toISOString();
  let item;
  if (ui.editingId) {
    const index = state.items.findIndex((row) => row.id === ui.editingId);
    const current = state.items[index];
    item = createItem({ ...current, ...data, id: current.id, createdAt: current.createdAt }, { now });
    state.items[index] = item;
  } else {
    item = createItem(data, { now });
    state.items.unshift(item);
  }

  try {
    if (ui.pendingPhoto) {
      await putPhoto(item.id, ui.pendingPhoto.blob, ui.pendingPhoto);
      const url = URL.createObjectURL(ui.pendingPhoto.blob);
      const old = photoUrls.get(item.id);
      if (old) URL.revokeObjectURL(old);
      photoUrls.set(item.id, url);
    } else if (ui.removePhoto) {
      await deletePhoto(item.id);
      const old = photoUrls.get(item.id);
      if (old) URL.revokeObjectURL(old);
      photoUrls.delete(item.id);
    }
  } catch (err) {
    toast(`写真を保存できませんでした（${err.message}）`);
  }

  save();
  closeSheet('sheetItem');
  renderStock();
  renderDecks();
  renderSettings();
  if (isOn('sheetDeckDetail')) renderDeckDetail();
  if (ui.tab === 'search') renderSearch();
  toast(ui.editingId ? '保存しました' : `${item.name} を追加しました`);
  ui.editingId = null;
}

async function deleteCurrentItem() {
  const item = state.items.find((row) => row.id === ui.editingId);
  if (!item) return;
  if (!confirm(`「${item.name}」を削除しますか？\n（デッキからも外れます）`)) return;
  state.items = state.items.filter((row) => row.id !== item.id);
  state.decks = removeItemFromDecks(state.decks, item.id);
  await deletePhoto(item.id).catch(() => {});
  const url = photoUrls.get(item.id);
  if (url) URL.revokeObjectURL(url);
  photoUrls.delete(item.id);
  save();
  closeSheet('sheetItem');
  renderStock();
  renderDecks();
  renderSettings();
  if (isOn('sheetDeckDetail')) renderDeckDetail();
  toast('削除しました');
  ui.editingId = null;
}

/* ---------------- 行のメニュー ---------------- */

function openRowMenu(id) {
  const item = state.items.find((row) => row.id === id);
  if (!item) return;
  ui.rowMenuId = id;
  setSheetTitle('rowMenuTitle', '機材');
  $('#rowMenuSub').textContent = `${item.maker ? `${item.maker} ` : ''}${item.name}`;
  $('#menuFav').setAttribute('aria-pressed', item.favorite ? 'true' : 'false');
  $('#menuFavLabel').textContent = item.favorite ? 'お気に入りを外す' : 'お気に入りにする';
  $('#menuNeed').setAttribute('aria-pressed', item.need ? 'true' : 'false');
  $('#menuNeedLabel').textContent = item.need ? '買うものから外す' : '買うものにする';
  openSheet('sheetRowMenu');
}

function updateItemById(id, patch) {
  const index = state.items.findIndex((row) => row.id === id);
  if (index < 0) return null;
  state.items[index] = createItem({
    ...state.items[index], ...patch, id, createdAt: state.items[index].createdAt,
  }, { now: new Date().toISOString() });
  return state.items[index];
}

/* ---------------- デッキ ---------------- */

function deckById(id) {
  return state.decks.find((deck) => deck.id === id) || null;
}

function replaceDeck(next) {
  const index = state.decks.findIndex((deck) => deck.id === next.id);
  if (index >= 0) state.decks[index] = next;
}

function openDeckSheet(mode = 'create', deckId = null) {
  ui.deckSheetMode = mode;
  ui.deckSheetId = deckId || '';
  const deck = deckId ? deckById(deckId) : null;
  setSheetTitle('deckTitle', mode === 'rename' ? 'デッキの名前' : 'デッキを作る');
  $('#fDeckName').value = deck ? deck.name : '';
  ui.presetId = deck ? deck.presetId : '';
  const presets = $('#deckPresets');
  presets.replaceChildren();
  for (const preset of DECK_PRESETS) {
    const chip = h('button', {
      type: 'button', class: 'fchip', 'aria-pressed': ui.presetId === preset.id ? 'true' : 'false',
      dataset: { preset: preset.id },
    }, preset.name);
    presets.append(chip);
  }
  $('#btnSaveDeck').textContent = mode === 'rename' ? '保存' : '作る';
  openSheet('sheetDeck');
}

function saveDeckSheet() {
  const name = $('#fDeckName').value.trim();
  if (!name) {
    toast('デッキ名を入れてください');
    $('#fDeckName').focus();
    return;
  }
  if (ui.deckSheetMode === 'rename' && ui.deckSheetId) {
    const deck = deckById(ui.deckSheetId);
    if (!deck) return;
    const next = renameDeck(deck, name);
    replaceDeck(next);
    save();
    closeSheet('sheetDeck');
    renderDecks();
    if (isOn('sheetDeckDetail')) renderDeckDetail();
    toast('名前を変えました');
    return;
  }
  const deck = createDeck({ name, presetId: ui.presetId });
  state.decks.push(deck);
  save();
  closeSheet('sheetDeck');
  renderDecks();
  toast('デッキを作りました');
  openDeckDetail(deck.id);
}

function openDeckDetail(id) {
  ui.deckId = id;
  const deck = deckById(id);
  if (!deck) return;
  renderDeckDetail();
  openSheet('sheetDeckDetail');
}

function renderDeckDetail() {
  const deck = deckById(ui.deckId);
  if (!deck) {
    closeSheet('sheetDeckDetail');
    return;
  }
  const summary = deckSummary(deck, state.items);
  setSheetTitle('deckDetailTitle', deck.name);
  const sum = $('#deckSummary');
  sum.replaceChildren();
  const cell = (value, label) => h('div', {}, h('b', { text: value }), h('span', { text: label }));
  sum.append(cell(formatCount(summary.points), '点数'));
  sum.append(cell(money(summary.value), '合計'));
  sum.append(cell(`${summary.checked} / ${summary.total}`, '確認済み'));

  const progress = $('#deckProgress');
  progress.setAttribute('aria-valuenow', String(summary.progress));
  progress.classList.toggle('done', summary.complete);
  progress.replaceChildren(h('i', { style: { width: `${summary.progress}%` } }));
  const label = $('#deckProgressLabel');
  label.textContent = deckProgressLabel(deck, state.items);
  label.classList.toggle('done', summary.complete);

  // ボディとレンズのマウントを照合して、使える／アダプター要をひと目で出す
  const advice = deckMountAdvice(summary.rows.map((row) => row.item).filter(Boolean));
  const mountNote = $('#deckMountNote');
  const adviceText = mountAdviceText(advice);
  mountNote.hidden = !adviceText;
  mountNote.textContent = adviceText;
  mountNote.classList.toggle('warn', advice.adapter.length > 0 && advice.usable.length === 0);
  const memoField = $('#deckMemo');
  if (memoField && memoField.value !== (deck.memo || '')) memoField.value = deck.memo || '';

  const box = $('#deckRows');
  box.replaceChildren();
  const wrap = h('div', { class: 'deckrows' });
  if (!summary.kinds) {
    wrap.append(h('div', { class: 'result-empty', text: '「機材を追加」から、持ち出す機材を入れてください' }));
  }
  for (const row of summary.rows) {
    const item = row.item;
    const node = h('div', {
      class: `checkrow${row.checked ? ' checked' : ''}${row.missing ? ' missing' : ''}`,
      dataset: { item: row.itemId },
    });
    const check = h('button', { type: 'button', class: 'checkbtn', 'aria-label': 'チェック', dataset: { action: 'check' }, 'aria-pressed': row.checked ? 'true' : 'false' });
    check.append(icon('check'));
    node.append(check);
    const main = h('div', { class: 'checkmain', role: 'button', tabindex: '0', dataset: { action: 'edit' } });
    const nameLine = h('div', { class: 'checkname' });
    nameLine.append(h('span', { class: 'checkname-text', text: item ? item.name : '（見つかりません）' }));
    if (item && item.mount) {
      // レンズはボディとの相性で色を変える（ボディはそのままの色）
      const status = categoryName(item.category) === 'レンズ' ? lensMountStatus(item, advice).status : 'body';
      nameLine.append(h('span', { class: `mounttag ${status}`, text: mountShort(item.mount) }));
    }
    main.append(nameLine);
    const sub = item
      ? [item.maker, item.model, `所持 ${item.qty}`].filter(Boolean).join(' ・ ')
      : '機材が削除されています';
    main.append(h('div', { class: 'checksub', text: sub }));
    node.append(main);
    const qty = h('div', { class: 'checkqty' });
    const dec = h('button', { type: 'button', class: 'qbtn', 'aria-label': '1減らす', dataset: { action: 'dec' } });
    dec.append(icon('minus'));
    const num = h('span', { class: `qnum${row.over ? ' over' : ''}`, text: String(row.qty) });
    const inc = h('button', { type: 'button', class: 'qbtn', 'aria-label': '1増やす', dataset: { action: 'inc' } });
    inc.append(icon('plus'));
    qty.append(dec, num, inc);
    node.append(qty);
    wrap.append(node);
  }
  const note = deckStateNote(deck, state.items);
  if (note) wrap.append(h('p', { class: 'micro', text: note }));
  box.append(wrap);

  $('#btnDeckReset').disabled = !deck.checked.length;
}

function updateDeck(mutator) {
  const deck = deckById(ui.deckId);
  if (!deck) return;
  const next = mutator(deck);
  replaceDeck(next);
  save();
  renderDeckDetail();
  renderDecks();
}

function openPicker(deckId) {
  ui.pickerDeckId = deckId;
  ui.pickerQ = '';
  $('#pickerQ').value = '';
  renderPicker();
  openSheet('sheetPicker');
}

function renderPicker() {
  const deck = deckById(ui.pickerDeckId);
  const box = $('#pickerList');
  box.replaceChildren();
  if (!deck) return;
  const q = ui.pickerQ.trim();
  const list = filterItems(state.items, { q, sort: 'name' });
  if (!list.length) {
    box.append(h('div', { class: 'result-empty', text: state.items.length ? '見つかりません' : '先に機材を追加してください' }));
    return;
  }
  for (const item of list) {
    const inDeck = deck.entries.find((entry) => entry.itemId === item.id);
    const row = h('div', { class: 'row' });
    row.append(thumbFor(item));
    const main = h('div', { class: 'row-main' });
    main.append(h('div', { class: 'row-name', text: item.name }));
    main.append(h('div', { class: 'row-sub', text: [item.maker, item.model].filter(Boolean).join(' ・ ') || categoryName(item.category) }));
    row.append(main);
    if (inDeck) row.append(h('span', { class: 'tag', text: `×${inDeck.qty}` }));
    const add = h('button', { class: 'addbtn', type: 'button', 'aria-label': `${item.name}を入れる`, dataset: { action: 'pick', item: item.id } });
    add.append(icon('plus'));
    row.append(add);
    box.append(row);
  }
}

function renderChooseDeck() {
  const box = $('#chooseDeckList');
  box.replaceChildren();
  if (!state.decks.length) {
    box.append(h('div', { class: 'result-empty', text: '先にデッキを作ってください' }));
    return;
  }
  for (const deck of state.decks) {
    const summary = deckSummary(deck, state.items);
    const row = h('button', { type: 'button', class: 'menubtn', dataset: { deck: deck.id } });
    row.append(icon('deck'));
    row.append(h('span', { text: deck.name }));
    row.append(h('small', { text: formatCount(summary.points) }));
    box.append(row);
  }
}

function openChooseDeck(itemId) {
  ui.chooseDeckItemId = itemId;
  renderChooseDeck();
  openSheet('sheetChooseDeck');
}

/* ---------------- 保管場所 ---------------- */

function renderFolderManage() {
  const box = $('#folderManageList');
  box.replaceChildren();
  const wrap = h('div', { class: 'folder-manage' });
  const favCount = state.items.filter((item) => item.favorite).length;
  const favRow = h('div', { class: 'folder-row' });
  favRow.append(h('span', { class: 'folder-dot', style: { background: '#c98a12' } }));
  favRow.append(h('span', { class: 'folder-name', text: 'お気に入り' }));
  favRow.append(h('span', { class: 'folder-count', text: `${favCount}件` }));
  wrap.append(favRow);

  for (const folder of state.folders) {
    const count = state.items.filter((item) => item.folderId === folder.id).length;
    const row = h('div', { class: 'folder-row' });
    row.append(h('span', { class: 'folder-dot', style: { background: folder.color } }));
    row.append(h('span', { class: 'folder-name', text: folder.name }));
    row.append(h('span', { class: 'folder-count', text: `${count}件` }));
    const edit = h('button', { class: 'mini-icon', type: 'button', 'aria-label': `${folder.name}の名前を変える`, dataset: { action: 'rename', folder: folder.id } });
    edit.append(icon('pen'));
    row.append(edit);
    const del = h('button', { class: 'mini-icon danger', type: 'button', 'aria-label': `${folder.name}を削除`, dataset: { action: 'delete', folder: folder.id } });
    del.append(icon('trash'));
    row.append(del);
    wrap.append(row);
  }
  box.append(wrap);
}

function openFolderEdit(mode, folderId = '') {
  ui.folderEditMode = mode;
  ui.folderEditId = folderId;
  const folder = state.folders.find((row) => row.id === folderId);
  setSheetTitle('folderEditTitle', mode === 'rename' ? '名前を変える' : '保管場所を追加');
  $('#fFolderName').value = folder ? folder.name : '';
  openSheet('sheetFolderEdit');
}

function saveFolderEdit() {
  const name = $('#fFolderName').value.trim();
  if (!name) {
    toast('名前を入れてください');
    return;
  }
  if (ui.folderEditMode === 'rename') {
    const folder = state.folders.find((row) => row.id === ui.folderEditId);
    if (folder) folder.name = name;
    toast('名前を変えました');
  } else {
    const palette = ['#4b7bab', '#8a6d3b', '#5c7a5c', '#7a5c7a', '#a05252', '#4f7a7a'];
    state.folders.push({
      id: uid('f'), name, color: palette[state.folders.length % palette.length], smart: false,
    });
    toast('保管場所を追加しました');
  }
  save();
  closeSheet('sheetFolderEdit');
  renderFolderManage();
  renderStock();
  renderSettings();
  if (ui.tab === 'search') renderSearch();
}

function deleteFolder(folderId) {
  const folder = state.folders.find((row) => row.id === folderId);
  if (!folder) return;
  if (state.folders.length <= 1) {
    toast('保管場所は1つ以上必要です');
    return;
  }
  if (!confirm(`「${folder.name}」を削除しますか？\n中の機材は先頭の保管場所へ移ります`)) return;
  const target = state.folders.find((row) => row.id !== folderId)?.id || 'dry-cabinet';
  for (const item of state.items) if (item.folderId === folderId) item.folderId = target;
  state.folders = state.folders.filter((row) => row.id !== folderId);
  if (ui.folderId === folderId) ui.folderId = '';
  if (state.settings.currentFolder === folderId) state.settings.currentFolder = '';
  save();
  renderFolderManage();
  renderStock();
  renderSettings();
}

/* ---------------- JAN 照合 ---------------- */

function renderJanResult(result) {
  const box = $('#janResult');
  box.replaceChildren();
  const wrap = h('div', {});
  if (result.kind === 'invalid') {
    wrap.append(h('p', { class: 'hint', text: result.message }));
    wrap.append(h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', 'data-close': 'sheetJan', text: '閉じる' })));
  } else if (result.kind === 'registered') {
    wrap.append(janCard(result.item));
    const actions = h('div', { class: 'actions' });
    actions.append(h('button', { class: 'btn primary', type: 'button', dataset: { action: 'jan-edit', id: result.item.id } }, '編集'));
    actions.append(h('button', { class: 'btn', type: 'button', dataset: { action: 'jan-deck', id: result.item.id } }, 'デッキに入れる'));
    wrap.append(actions);
  } else if (result.kind === 'catalog') {
    const entry = result.entry;
    wrap.append(h('div', { class: 'jan-card' },
      h('div', { class: 'jan-thumb' }, icon(categoryIcon(entry.category))),
      h('div', { class: 'jan-main' },
        h('b', { text: entry.name }),
        h('span', { text: [entry.maker, entry.model].filter(Boolean).join(' ・ ') }),
        h('span', { class: 'price', text: entry.price ? money(entry.price) : '価格なし' }))));
    const actions = h('div', { class: 'actions' });
    actions.append(h('button', { class: 'btn primary', type: 'button', dataset: { action: 'jan-add', jan: entry.jan } }, '機材に追加'));
    actions.append(h('button', { class: 'btn', type: 'button', dataset: { action: 'jan-product', jan: entry.jan } }, '通販で探す'));
    wrap.append(actions);
  } else {
    wrap.append(h('p', { class: 'hint', text: 'カタログに無いJANです' }));
    wrap.append(h('p', { class: 'micro', text: result.jan }));
    wrap.append(h('div', { class: 'actions' },
      h('button', { class: 'btn primary', type: 'button', dataset: { action: 'jan-new', jan: result.jan } }, 'このJANで登録')));
  }
  box.append(wrap);
}

function janCard(item) {
  return h('div', { class: 'jan-card' },
    thumbFor(item, 'jan-thumb'),
    h('div', { class: 'jan-main' },
      h('b', { text: item.name }),
      h('span', { text: [item.maker, item.model].filter(Boolean).join(' ・ ') || categoryName(item.category) }),
      h('span', { class: 'price', text: `${item.price ? money(itemValue(item)) : '価格なし'} ・ ${folderLabel(state.folders, item.folderId)}` })));
}

function handleJAN(raw) {
  const jan = normalizeJAN(raw);
  if (!jan) return;
  const result = classifyJAN(jan, { items: state.items, dict: JAN_DICTIONARY });
  renderJanResult(result);
  openSheet('sheetJan');
  if (result.kind !== 'invalid') {
    $('#searchQ').value = jan;
    ui.searchQ = jan;
    renderSearch();
  }
}

/* ---------------- バーコード ---------------- */

function scanSupportedHere() {
  const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  return chooseScanStrategy({
    hasNativePlugin: Boolean(nativeScannerPlugin()),
    hasBarcodeDetector: typeof BarcodeDetector === 'function',
    secureContext: secure,
    canLoadVendor: true,
  });
}

async function stopScan() {
  if (scan.detectorTimer) {
    clearInterval(scan.detectorTimer);
    scan.detectorTimer = null;
  }
  if (scan.stream) {
    for (const track of scan.stream.getTracks()) track.stop();
    scan.stream = null;
  }
  const video = $('#scanVideo');
  if (video) {
    video.pause?.();
    video.srcObject = null;
    video.hidden = true;
  }
  if (scan.html5) {
    try {
      await scan.html5.stop();
      scan.html5.clear();
    } catch {
      /* 止められなくても続ける */
    }
    scan.html5 = null;
  }
  if (scan.native) {
    try {
      await scan.native.stopScan();
    } catch {
      /* すでに閉じている */
    }
    scan.native = null;
  }
}

async function openScan() {
  ui.facing = normalizeFacing(state.settings.facing || 'environment');
  $('#facingLabel').textContent = facingLabel(ui.facing);
  $('#scanModeNote').textContent = '1本読むと閉じます';
  $('#scanMsg').textContent = 'カメラを起動しています…';
  $('#scanStatus').textContent = '';
  $('#scanReticle').hidden = false;
  openSheet('sheetScan');
  await startScan();
}

async function startScan() {
  await stopScan();
  const strategy = scanSupportedHere();
  const btnFacing = $('#btnFacing');
  btnFacing.hidden = !canChooseFacing(strategy);
  $('#scanReticle').hidden = false;
  if (strategy === 'manual') {
    $('#scanMsg').textContent = 'カメラを開けません。下の欄にJANを入れてください';
    return;
  }
  if (strategy === 'native') {
    const plugin = nativeScannerPlugin();
    scan.native = plugin;
    $('#scanMsg').textContent = 'バーコードを画面の枠に写してください';
    try {
      const result = await plugin.startScan(nativeScanOptions(ui.facing));
      const value = result?.barcodes?.[0]?.rawValue;
      if (value) await onScanned(value);
    } catch (err) {
      $('#scanMsg').textContent = err?.message ? String(err.message) : '読み取れませんでした。下の欄にJANを入れてください';
    }
    return;
  }
  if (strategy === 'barcode-detector') {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: facingConstraints(ui.facing) });
      scan.stream = stream;
      const video = $('#scanVideo');
      video.hidden = false;
      video.srcObject = stream;
      await video.play();
      $('#scanMsg').hidden = true;
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128'] });
      let busy = false;
      scan.detectorTimer = setInterval(async () => {
        if (busy) return;
        busy = true;
        try {
          const codes = await detector.detect(video);
          const raw = codes[0]?.rawValue;
          if (raw) {
            clearInterval(scan.detectorTimer);
            scan.detectorTimer = null;
            await onScanned(raw);
          }
        } catch {
          /* 1コマの失敗は無視 */
        } finally {
          busy = false;
        }
      }, 220);
    } catch {
      $('#scanMsg').textContent = 'カメラを開けませんでした。下の欄にJANを入れてください';
    }
    return;
  }
  // html5-qrcode（iOS WKWebView など）
  try {
    const Ctor = await loadVendorScanner();
    if (!Ctor) throw new Error('スキャナを読み込めません');
    const box = $('#scanBox');
    box.replaceChildren(h('div', { id: 'qrReader', style: { width: '100%' } }));
    const reader = new Ctor('qrReader', vendorScannerOptions());
    scan.html5 = reader;
    $('#scanMsg').hidden = true;
    await reader.start(scannerFacingConfig(ui.facing), vendorStartConfig(), async (textValue) => {
      await onScanned(textValue);
    }, () => {});
  } catch {
    $('#scanMsg').hidden = false;
    $('#scanMsg').textContent = 'カメラを開けませんでした。下の欄にJANを入れてください';
  }
}

async function onScanned(value) {
  const jan = normalizeJAN(value);
  if (!jan) return;
  $('#scanStatus').textContent = `読取：${jan}`;
  await stopScan();
  closeSheet('sheetScan');
  handleJAN(jan);
}

/* ---------------- バックアップ・iCloud ---------------- */

function scheduleCloudPush() {
  if (!icloud.available) return;
  clearTimeout(icloud.pushTimer);
  icloud.pushTimer = setTimeout(async () => {
    const text = cloudBackupText(state);
    const res = await writeCloud(icloud.plugin, text);
    if (res.ok) {
      icloud.savedAt = new Date().toISOString();
      updateIcloudUi();
    }
  }, SYNC_DEBOUNCE_MS);
}

async function initIcloud() {
  const plugin = icloudPlugin();
  if (!plugin) {
    icloud.available = false;
    icloud.reason = 'no-plugin';
    updateIcloudUi();
    return;
  }
  icloud.plugin = plugin;
  const status = await cloudStatus(plugin);
  icloud.available = status.available;
  icloud.reason = status.reason;
  if (!status.available) {
    updateIcloudUi();
    return;
  }
  const text = await readCloud(plugin);
  const cloud = parseCloudBackup(text);
  const fresh = state.items.length === 0 && state.decks.length === 0;
  const decision = decideStartup({ fresh, cloud, local: state });
  if (cloud) icloud.savedAt = cloud.savedAt || cloud.stateUpdatedAt || '';
  if (decision.action === 'restore' && cloud) {
    state = normalizeState(cloud.state);
    save();
    renderAll();
    toast('iCloudから復元しました');
  } else if (decision.action === 'pull' && cloud) {
    icloud.pending = cloud;
  } else if (decision.action === 'push') {
    scheduleCloudPush();
  }
  updateIcloudUi();
}

async function restoreFromIcloud() {
  if (!icloud.pending) return;
  const at = icloud.pending.savedAt ? new Date(icloud.pending.savedAt).toLocaleString('ja-JP') : '';
  if (!confirm(`iCloudのバックアップ${at ? `（${at}）` : ''}で、いまのデータを置き換えます。\nよろしいですか？`)) return;
  state = normalizeState(icloud.pending.state);
  icloud.pending = null;
  save();
  renderAll();
  toast('iCloudから復元しました');
}

async function doExport(kind) {
  const content = kind === 'json' ? exportState(state) : stateToCSV(state.items);
  const result = await exportFile({ kind, content });
  const message = exportFailureMessage(result);
  if (message) {
    toast(message);
    return;
  }
  if (!result.canceled) toast(kind === 'json' ? 'バックアップを保存しました' : 'CSVを保存しました');
}

async function importFile(file) {
  if (!file) return;
  try {
    const textValue = await file.text();
    const incoming = importState(textValue);
    const replace = confirm('いまのデータを置き換えますか？\n（キャンセルでまとめて追加）');
    if (replace) {
      state = incoming;
    } else {
      state = mergeStates(state, incoming);
    }
    save();
    renderAll();
    toast(replace ? '復元しました' : 'まとめて追加しました');
  } catch (err) {
    toast(err.message || 'バックアップを読めませんでした');
  }
}

/* ---------------- チュートリアル ---------------- */

const GUIDE_STEPS = [
  ['機材を入れる', '右下の「＋」から、商品名と価格を入れるだけ。JANや写真はあとから足せます。'],
  ['保管場所で分ける', '上のチップで防湿庫・カメラバッグ・自宅などを切り替えます。「編集」から増やせます。'],
  ['カタログから足す', 'メーカー ＞ シリーズを開いて「＋」。価格とJANがそのまま入ります。'],
  ['デッキを作る', '取材用・旅行用などの持ち出しセット。開くと出発前チェックリストになります。'],
  ['出発前にチェック', '1つずつ確認して、終わったら「すべて未チェックに戻す」。次の撮影に使い回せます。'],
  ['金額を隠す', '総額の目のアイコンで、人に見せるときだけ金額を隠せます。'],
];

/* ---------------- 全体の描画 ---------------- */

function renderAll() {
  renderStock();
  renderDecks();
  renderSettings();
  updateIcloudUi();
  if (ui.tab === 'catalog') renderCatalog();
  if (ui.tab === 'search') renderSearch();
}

/* ---------------- イベント ---------------- */

function bindEvents() {
  // タブ
  $('#tabbar').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-tab]');
    if (button) setTab(button.dataset.tab);
  });

  // ヘッダー
  $('#btnHeaderSearch').addEventListener('click', () => {
    setTab('search');
    setTimeout(() => $('#searchQ').focus(), 120);
  });
  $('#btnHeaderMore').addEventListener('click', () => {
    if (ui.tab === 'stock') {
      renderFolderManage();
      openSheet('sheetFolders');
    } else {
      renderSettings();
      setTab('settings');
    }
  });

  // シートを閉じる（data-close / マスク）
  document.addEventListener('click', (event) => {
    const closer = event.target.closest('[data-close]');
    if (closer) {
      closeSheet(closer.dataset.close);
      return;
    }
    if (event.target.id === 'mask') closeTopSheet();
  });

  // 総額の表示切り替え
  $('#btnMask').addEventListener('click', () => {
    state.settings.maskAmounts = !state.settings.maskAmounts;
    save();
    renderStock();
    renderDecks();
    renderSettings();
    if (isOn('sheetDeckDetail')) renderDeckDetail();
  });

  // 保管場所のチップ
  $('#folderBar').addEventListener('click', (event) => {
    if (event.target.closest('#btnManageFolders')) {
      renderFolderManage();
      openSheet('sheetFolders');
      return;
    }
    const chip = event.target.closest('button[data-folder]');
    if (!chip) return;
    ui.folderId = chip.dataset.folder;
    state.settings.currentFolder = ui.folderId;
    save({ touch: false });
    renderStock();
    renderSettings();
  });

  // 買うもの・お気に入り・並べ替え
  $('#chipNeed').addEventListener('click', () => {
    ui.need = !ui.need;
    if (ui.need) ui.fav = false;
    renderStock();
  });
  $('#chipFav').addEventListener('click', () => {
    ui.fav = !ui.fav;
    if (ui.fav) ui.need = false;
    renderStock();
  });
  $('#btnSort').addEventListener('click', () => {
    const chips = $('#sortChips');
    chips.replaceChildren();
    for (const mode of SORT_MODES) {
      chips.append(h('button', {
        type: 'button', class: 'fchip', 'aria-pressed': state.settings.sort === mode.id ? 'true' : 'false',
        dataset: { sort: mode.id },
      }, mode.name));
    }
    openSheet('sheetSort');
  });
  $('#sortChips').addEventListener('click', (event) => {
    const chip = event.target.closest('button[data-sort]');
    if (!chip) return;
    state.settings.sort = chip.dataset.sort;
    save();
    closeSheet('sheetSort');
    renderStock();
    renderSettings();
  });

  // 機材の行（タップで編集・⋯でメニュー）
  $('#itemList').addEventListener('click', (event) => {
    const row = event.target.closest('.row[data-id]');
    if (!row) return;
    if (event.target.closest('[data-action="menu"]')) {
      openRowMenu(row.dataset.id);
      return;
    }
    openItemSheet(row.dataset.id);
  });
  $('#stockEmpty').addEventListener('click', (event) => {
    if (event.target.closest('#btnEmptyAdd')) openItemSheet(null, { folderId: ui.folderId });
  });

  // デッキ一覧
  $('#deckList').addEventListener('click', (event) => {
    const card = event.target.closest('.deckcard[data-id]');
    if (!card) return;
    if (event.target.closest('[data-action="deck-menu"]')) {
      ui.deckId = card.dataset.id;
      openSheet('sheetDeckMenu');
      return;
    }
    openDeckDetail(card.dataset.id);
  });
  $('#deckEmpty').addEventListener('click', (event) => {
    if (event.target.closest('#btnEmptyDeck')) openDeckSheet('create');
  });

  // FAB
  $('#btnAdd').addEventListener('click', () => {
    if (ui.tab === 'decks') openDeckSheet('create');
    else openItemSheet(null, { folderId: ui.folderId });
  });
  $('#btnScan').addEventListener('click', openScan);

  // カタログ
  $('#catQ').addEventListener('input', () => {
    ui.catQ = $('#catQ').value;
    renderCatalog();
  });
  $('#catQClear').addEventListener('click', () => {
    $('#catQ').value = '';
    ui.catQ = '';
    renderCatalog();
  });
  $('#catTree').addEventListener('click', (event) => {
    const add = event.target.closest('[data-action="add"]');
    if (add) {
      addCatalogToStock(add.dataset.key || add.dataset.jan);
      return;
    }
    const product = event.target.closest('.catitem[data-key]');
    if (product) {
      openProductSheet(product.dataset.key);
      return;
    }
    const more = event.target.closest('[data-more-maker]');
    if (more) {
      const key = `${more.dataset.moreMaker}\u0000${more.dataset.moreSeries}`;
      const current = ui.seriesShown.get(key) || SERIES_PAGE;
      ui.seriesShown.set(key, current + SERIES_STEP);
      renderCatalog();
      return;
    }
    const seriesHead = event.target.closest('.shead[data-series]');
    if (seriesHead) {
      const key = `${seriesHead.dataset.maker}\u0000${seriesHead.dataset.series}`;
      if (ui.openSeries.has(key)) ui.openSeries.delete(key);
      else ui.openSeries.add(key);
      renderCatalog();
      return;
    }
    const makerHead = event.target.closest('.thead[data-maker]');
    if (makerHead) {
      const name = makerHead.dataset.maker;
      if (ui.openMakers.has(name)) ui.openMakers.delete(name);
      else ui.openMakers.add(name);
      renderCatalog();
    }
  });
  $('#catToggleAll').addEventListener('click', () => {
    if (ui.openMakers.size || ui.openSeries.size) {
      ui.openMakers.clear();
      ui.openSeries.clear();
    } else {
      // メーカーだけを開く（シリーズの中の商品は、タップしたシリーズだけ出す）。
      // 2.5万件を一度に組み立てると固まるため、「すべて開く」でもシリーズ見出しまでにする。
      const tree = catalogTree(JAN_DICTIONARY);
      for (const maker of tree) ui.openMakers.add(maker.name);
    }
    renderCatalog();
  });

  // 商品の詳細（タップで開く。キーボードは Enter / スペース）
  $('#btnProductAdd').addEventListener('click', () => {
    if (!productKey) return;
    addCatalogToStock(productKey);
    closeSheet('sheetProduct');
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target;
    const row = target && target.closest ? target.closest('.catitem[data-key]') : null;
    if (!row) return;
    event.preventDefault();
    openProductSheet(row.dataset.key);
  });

  // 検索
  $('#searchQ').addEventListener('input', () => {
    ui.searchQ = $('#searchQ').value;
    renderSearch();
  });
  $('#searchQClear').addEventListener('click', () => {
    $('#searchQ').value = '';
    ui.searchQ = '';
    renderSearch();
    $('#searchQ').focus();
  });
  $('#btnLookup').addEventListener('click', () => {
    const jan = normalizeJAN($('#janInput').value);
    if (!jan) {
      toast('JANを入れてください');
      return;
    }
    handleJAN(jan);
  });
  $('#janInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      $('#btnLookup').click();
    }
  });
  $('#btnScanSearch').addEventListener('click', openScan);
  $('#btnManualAdd').addEventListener('click', () => openItemSheet(null));
  $('#searchResults').addEventListener('click', (event) => {
    const add = event.target.closest('[data-action="add"]');
    if (add) {
      addCatalogToStock(add.dataset.key || add.dataset.jan);
      return;
    }
    const product = event.target.closest('.catitem[data-key]');
    if (product) {
      openProductSheet(product.dataset.key);
      return;
    }
    const row = event.target.closest('.row[data-id]');
    if (!row) return;
    if (event.target.closest('[data-action="menu"]')) {
      openRowMenu(row.dataset.id);
      return;
    }
    openItemSheet(row.dataset.id);
  });

  // 機材シート
  $('#itemForm').addEventListener('submit', saveItemForm);
  // マウントはカテゴリで出し分け、空のときは名前から候補を入れる
  const fillMountGuess = () => {
    const select = $('#fMount');
    if (!select || select.value) return;
    const guess = inferMount({
      name: $('#fName').value, maker: $('#fMaker').value, model: $('#fModel').value, category: $('#fCategory').value,
    });
    if (guess) select.value = guess;
  };
  $('#fCategory').addEventListener('change', () => {
    syncMountField();
    fillMountGuess();
  });
  $('#fName').addEventListener('blur', fillMountGuess);
  $('#btnDeleteItem').addEventListener('click', deleteCurrentItem);
  $('#fFav').addEventListener('click', () => {
    const on = $('#fFav').getAttribute('aria-pressed') === 'true';
    $('#fFav').setAttribute('aria-pressed', on ? 'false' : 'true');
  });
  $('#fNeed').addEventListener('click', () => {
    const on = $('#fNeed').getAttribute('aria-pressed') === 'true';
    $('#fNeed').setAttribute('aria-pressed', on ? 'false' : 'true');
  });
  $('#itemForm').addEventListener('click', (event) => {
    const step = event.target.closest('[data-qstep]');
    if (!step) return;
    const input = $('#fQty');
    input.value = String(clampQty(Number(input.value) + Number(step.dataset.qstep), 0));
  });
  $('#btnPhotoPick').addEventListener('click', () => $('#fPhoto').click());
  $('#fPhoto').addEventListener('change', async () => {
    const file = $('#fPhoto').files?.[0];
    if (!file) return;
    try {
      const photo = await compressImageFile(file);
      ui.pendingPhoto = photo;
      ui.removePhoto = false;
      const url = URL.createObjectURL(photo.blob);
      $('#photoPrev').replaceChildren(h('img', { src: url, alt: '' }));
      $('#btnPhotoClear').hidden = false;
    } catch (err) {
      toast(err.message || '写真を読み込めませんでした');
    }
    $('#fPhoto').value = '';
  });
  $('#btnPhotoClear').addEventListener('click', () => {
    ui.pendingPhoto = null;
    ui.removePhoto = true;
    $('#photoPrev').replaceChildren(h('span', { text: '写真なし' }));
    $('#btnPhotoClear').hidden = true;
  });
  $('#btnFetchImage').addEventListener('click', async () => {
    const jan = normalizeJAN($('#fJan').value);
    if (!/^\d{13}$/.test(jan)) {
      toast('先にJANを13桁で入れてください');
      return;
    }
    $('#imageHint').textContent = '画像を探しています…';
    try {
      const info = await fetchProductImageInfo(jan);
      $('#fImageUrl').value = info.imageUrl;
      $('#imageHint').textContent = [info.shopName, info.itemPrice ? formatMoney(info.itemPrice) : ''].filter(Boolean).join(' ・ ') || '画像を取得しました';
      if (info.itemPrice && !$('#fPrice').value) $('#fPrice').value = String(info.itemPrice);
    } catch (err) {
      $('#imageHint').textContent = err.message || '画像を取得できませんでした';
    }
  });

  // 行メニュー
  $('#menuEdit').addEventListener('click', () => {
    const id = ui.rowMenuId;
    closeSheet('sheetRowMenu');
    openItemSheet(id);
  });
  $('#menuFav').addEventListener('click', () => {
    const item = state.items.find((row) => row.id === ui.rowMenuId);
    if (!item) return;
    updateItemById(item.id, { favorite: !item.favorite });
    save();
    closeSheet('sheetRowMenu');
    renderStock();
    renderDecks();
    renderSettings();
  });
  $('#menuNeed').addEventListener('click', () => {
    const item = state.items.find((row) => row.id === ui.rowMenuId);
    if (!item) return;
    updateItemById(item.id, { need: !item.need });
    save();
    closeSheet('sheetRowMenu');
    renderStock();
    renderSettings();
  });
  $('#menuDeck').addEventListener('click', () => {
    const id = ui.rowMenuId;
    closeSheet('sheetRowMenu');
    openChooseDeck(id);
  });
  $('#menuDelete').addEventListener('click', async () => {
    const id = ui.rowMenuId;
    closeSheet('sheetRowMenu');
    const item = state.items.find((row) => row.id === id);
    if (!item) return;
    if (!confirm(`「${item.name}」を削除しますか？\n（デッキからも外れます）`)) return;
    state.items = state.items.filter((row) => row.id !== id);
    state.decks = removeItemFromDecks(state.decks, id);
    await deletePhoto(id).catch(() => {});
    const url = photoUrls.get(id);
    if (url) URL.revokeObjectURL(url);
    photoUrls.delete(id);
    save();
    renderStock();
    renderDecks();
    renderSettings();
    toast('削除しました');
  });

  // デッキ作成・名前変更
  $('#btnSaveDeck').addEventListener('click', saveDeckSheet);
  $('#deckPresets').addEventListener('click', (event) => {
    const chip = event.target.closest('button[data-preset]');
    if (!chip) return;
    const preset = DECK_PRESETS.find((row) => row.id === chip.dataset.preset);
    if (!preset) return;
    ui.presetId = preset.id;
    $('#fDeckName').value = preset.name;
    for (const button of $$('#deckPresets .fchip')) {
      button.setAttribute('aria-pressed', button.dataset.preset === preset.id ? 'true' : 'false');
    }
  });

  // デッキ詳細
  $('#deckRows').addEventListener('click', (event) => {
    const node = event.target.closest('[data-item]');
    if (!node) return;
    const itemId = node.dataset.item;
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'check') {
      updateDeck((deck) => toggleChecked(deck, itemId));
      return;
    }
    if (action === 'inc') {
      updateDeck((deck) => {
        const entry = deck.entries.find((row) => row.itemId === itemId);
        return entry ? setEntryQty(deck, itemId, entry.qty + 1) : addEntry(deck, itemId, 1);
      });
      return;
    }
    if (action === 'dec') {
      updateDeck((deck) => {
        const entry = deck.entries.find((row) => row.itemId === itemId);
        if (!entry) return deck;
        if (entry.qty <= 1) return removeEntry(deck, itemId);
        return setEntryQty(deck, itemId, entry.qty - 1);
      });
      return;
    }
    if (action === 'edit') openItemSheet(itemId);
  });
  $('#btnDeckReset').addEventListener('click', () => {
    updateDeck((deck) => resetChecks(deck));
    toast('チェックを戻しました');
  });
  $('#btnDeckAdd').addEventListener('click', () => openPicker(ui.deckId));
  // 構成メモ（入力のたびにデッキと一緒に保存する）
  const commitDeckMemo = () => {
    const deck = deckById(ui.deckId);
    if (!deck) return;
    const text = ($('#deckMemo').value || '').slice(0, 300);
    if (deck.memo === text) return;
    replaceDeck({ ...deck, memo: text, updatedAt: new Date().toISOString() });
    save();
  };
  $('#deckMemo').addEventListener('input', commitDeckMemo);
  $('#deckMemo').addEventListener('blur', commitDeckMemo);
  $('#btnDeckMenu').addEventListener('click', () => openSheet('sheetDeckMenu'));
  $('#deckMenuRename').addEventListener('click', () => {
    closeSheet('sheetDeckMenu');
    openDeckSheet('rename', ui.deckId);
  });
  $('#deckMenuDuplicate').addEventListener('click', () => {
    const deck = deckById(ui.deckId);
    if (!deck) return;
    const copy = duplicateDeck(deck, { name: nextDeckName(state.decks, `${deck.name} のコピー`) });
    state.decks.push(copy);
    save();
    closeSheet('sheetDeckMenu');
    renderDecks();
    toast('複製しました');
  });
  $('#deckMenuDelete').addEventListener('click', () => {
    const deck = deckById(ui.deckId);
    if (!deck) return;
    closeSheet('sheetDeckMenu');
    if (!confirm(`「${deck.name}」を削除しますか？\n（機材そのものは消えません）`)) return;
    state.decks = state.decks.filter((row) => row.id !== deck.id);
    save();
    closeSheet('sheetDeckDetail');
    renderDecks();
    toast('削除しました');
  });

  // デッキに入れる機材を選ぶ
  $('#pickerQ').addEventListener('input', () => {
    ui.pickerQ = $('#pickerQ').value;
    renderPicker();
  });
  $('#pickerList').addEventListener('click', (event) => {
    const add = event.target.closest('[data-action="pick"]');
    if (!add) return;
    const deck = deckById(ui.pickerDeckId);
    if (!deck) return;
    const next = addEntry(deck, add.dataset.item, 1);
    replaceDeck(next);
    save();
    renderPicker();
    if (isOn('sheetDeckDetail')) renderDeckDetail();
    renderDecks();
  });

  // どのデッキに入れるか
  $('#chooseDeckList').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-deck]');
    if (!button) return;
    const deck = deckById(button.dataset.deck);
    if (!deck) return;
    const next = addEntry(deck, ui.chooseDeckItemId, 1);
    replaceDeck(next);
    save();
    closeSheet('sheetChooseDeck');
    renderDecks();
    if (isOn('sheetDeckDetail')) renderDeckDetail();
    toast(`「${deck.name}」に入れました`);
  });

  // 保管場所の管理
  $('#btnAddFolder').addEventListener('click', () => openFolderEdit('create'));
  $('#folderManageList').addEventListener('click', (event) => {
    const rename = event.target.closest('[data-action="rename"]');
    if (rename) {
      openFolderEdit('rename', rename.dataset.folder);
      return;
    }
    const del = event.target.closest('[data-action="delete"]');
    if (del) deleteFolder(del.dataset.folder);
  });
  $('#btnSaveFolder').addEventListener('click', saveFolderEdit);

  // JAN照合の結果
  $('#janResult').addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    if (action === 'jan-edit') {
      closeSheet('sheetJan');
      openItemSheet(button.dataset.id);
    } else if (action === 'jan-deck') {
      closeSheet('sheetJan');
      openChooseDeck(button.dataset.id);
    } else if (action === 'jan-add') {
      addCatalogToStock(button.dataset.jan);
      closeSheet('sheetJan');
    } else if (action === 'jan-new') {
      closeSheet('sheetJan');
      openItemSheet(null, { jan: button.dataset.jan });
    } else if (action === 'jan-product') {
      closeSheet('sheetJan');
      openProductSheet(button.dataset.jan);
    }
  });

  // スキャン
  $('#btnFacing').addEventListener('click', async () => {
    ui.facing = toggleFacing(ui.facing);
    state.settings.facing = ui.facing;
    save();
    $('#facingLabel').textContent = facingLabel(ui.facing);
    await startScan();
  });
  $('#btnRescan').addEventListener('click', startScan);
  $('#btnManualLookup').addEventListener('click', () => {
    const jan = normalizeJAN($('#manualJan').value);
    if (!jan) {
      toast('JANを入れてください');
      return;
    }
    stopScan();
    closeSheet('sheetScan');
    handleJAN(jan);
  });
  $('#manualJan').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      $('#btnManualLookup').click();
    }
  });

  // 設定
  $('#themeChips').addEventListener('click', (event) => {
    const chip = event.target.closest('button[data-theme]');
    if (!chip) return;
    state.settings.theme = chip.dataset.theme;
    save();
    applyTheme();
    renderSettings();
  });
  $('#setMask').addEventListener('click', () => {
    state.settings.maskAmounts = !state.settings.maskAmounts;
    save();
    renderSettings();
    renderStock();
    renderDecks();
  });
  $('#btnExport').addEventListener('click', () => doExport('json'));
  $('#btnCsv').addEventListener('click', () => doExport('csv'));
  $('#btnImport').addEventListener('click', () => $('#fileImport').click());
  $('#fileImport').addEventListener('change', async () => {
    const file = $('#fileImport').files?.[0];
    $('#fileImport').value = '';
    await importFile(file);
  });
  $('#btnIcloudRestore').addEventListener('click', restoreFromIcloud);
  $('#btnGuide').addEventListener('click', () => {
    const list = $('#guideList');
    list.replaceChildren();
    GUIDE_STEPS.forEach(([title, body], index) => {
      list.append(h('div', { class: 'guide-step' },
        h('div', { class: 'guide-num', text: String(index + 1) }),
        h('div', { class: 'guide-text' }, h('b', { text: title }), h('span', { text: body }))));
    });
    openSheet('sheetGuide');
  });
  $('#btnSamples').addEventListener('click', () => {
    if (state.items.length && !confirm('サンプルを追加しますか？\n（いまの機材はそのまま残ります）')) return;
    const samples = buildSamples();
    state.items.push(...samples.items);
    state.decks.push(...samples.decks);
    save();
    renderAll();
    toast('サンプルを入れました');
  });
  $('#btnWipe').addEventListener('click', async () => {
    if (!confirm('全データを削除します。\n元に戻せません。よろしいですか？')) return;
    state = blankState();
    try {
      await store.clear();
      await Promise.all([...photoUrls.values()].map((url) => URL.revokeObjectURL(url)));
    } catch {
      /* 消せなくても画面上は空になる */
    }
    photoUrls = new Map();
    save();
    renderAll();
    if (icloud.available) {
      const text = cloudBackupText(state);
      await writeCloud(icloud.plugin, text).catch(() => {});
    }
    toast('全データを削除しました');
  });

  // 法務・サポートは、同梱ページをアプリ内で読む（外部ブラウザを開かない）
  document.addEventListener('click', async (event) => {
    const link = event.target.closest('a[data-legal]');
    if (!link) return;
    event.preventDefault();
    const file = link.dataset.legal;
    const titles = { 'privacy.html': 'プライバシー', 'terms.html': '利用規約', 'support.html': 'サポート' };
    setSheetTitle('legalTitle', titles[file] || '法務');
    const body = $('#legalBody');
    body.replaceChildren(h('p', { class: 'micro', text: '読み込んでいます…' }));
    openSheet('sheetLegal');
    try {
      const res = await fetch(file, { cache: 'no-cache' });
      const textValue = await res.text();
      const doc = new DOMParser().parseFromString(textValue, 'text/html');
      const main = doc.querySelector('main');
      if (!main) throw new Error('本文がありません');
      main.querySelector('h1')?.remove();
      main.querySelector('.back')?.remove();
      body.innerHTML = main.innerHTML;
      for (const anchor of body.querySelectorAll('a')) {
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
        anchor.removeAttribute('data-legal');
      }
      body.prepend(h('p', { class: 'micro legal-lead', text: '同梱のページを表示しています' }));
      body.scrollTop = 0;
    } catch {
      body.replaceChildren(
        h('p', { class: 'hint', text: 'ページを開けませんでした。通信環境を確かめてください' }),
        h('a', { class: 'btn', href: file, target: '_blank', rel: 'noopener noreferrer', text: 'ブラウザで開く' }),
      );
    }
  });

  // 画面の外側・戻る（シートを閉じる）
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && sheetStack.length) closeTopSheet();
  });
}

/* ---------------- 起動 ---------------- */

async function init() {
  state = await store.load();
  applyTheme();
  ui.folderId = state.settings.currentFolder || '';
  ui.facing = normalizeFacing(state.settings.facing || 'environment');
  await loadPhotos();
  bindEvents();
  renderAll();
  setTab('stock');
  // カタログ検索用の文字列を裏で温めておく（最初の入力で引っかからないように）
  warmSearchCache().catch(() => {});
  try {
    setupAdBanner();
  } catch {
    /* 広告が出せなくてもアプリは使える */
  }
  initIcloud();
  if (window.matchMedia) {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', () => {
        if (state.settings.theme === 'auto') applyTheme();
      });
    }
  }
  // 画面に戻ったとき、写真が増えていれば読み直す
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && photoUrls.size === 0) loadPhotos().then(renderStock);
  });
}

init();
