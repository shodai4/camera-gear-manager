// カメリコ 本体のデータと計算（DOM に触らない）。
// ここにある関数は node --test からそのまま呼べる。
//
// 保存の考え方（維持費0円）:
//   - すぐ読める localStorage を正とし、同じ内容を IndexedDB にも置く。
//   - 起動時は localStorage を読み、空のときだけ IndexedDB から拾う。
//   - どちらも無い端末（テスト・プライベートブラウズ）ではメモリだけに載せる。
import { inferMount, normalizeMount } from './mount.js';

export const APP_NAME = 'カメリコ';
export const APP_FULL_NAME = 'カメリコ〜カメラ機材を管理するアプリ〜';
export const STORAGE_KEY = 'camera-gear-manager/v1';
export const APP_VERSION = 1;

/** 機材のカテゴリ（この並びがグラフと絞り込みの順） */
export const CATEGORIES = [
  { id: 'body', name: 'ボディ', icon: 'i-camera' },
  { id: 'lens', name: 'レンズ', icon: 'i-lens' },
  { id: 'tripod', name: '三脚', icon: 'i-tripod' },
  { id: 'media', name: 'メディア', icon: 'i-sd' },
  { id: 'light', name: '照明', icon: 'i-light' },
  { id: 'bag', name: 'バッグ', icon: 'i-bag' },
  { id: 'filter', name: 'フィルター', icon: 'i-filter' },
  { id: 'accessory', name: 'アクセサリ', icon: 'i-plug' },
];

export const CATEGORY_NAMES = CATEGORIES.map((c) => c.name);

/** カテゴリの表示名（id・名前のどちらを渡しても通す。不明は「アクセサリ」） */
export function categoryName(value) {
  const s = String(value ?? '').trim();
  const hit = CATEGORIES.find((c) => c.id === s || c.name === s);
  return hit ? hit.name : 'アクセサリ';
}

export function categoryId(value) {
  const s = String(value ?? '').trim();
  const hit = CATEGORIES.find((c) => c.id === s || c.name === s);
  return hit ? hit.id : 'accessory';
}

export function categoryIcon(value) {
  const id = categoryId(value);
  return CATEGORIES.find((c) => c.id === id)?.icon || 'i-plug';
}

/** 保管場所。お気に入りだけは中身を持たない仮想フォルダ（星の付いた機材をまとめる） */
export const FAVORITE_FOLDER_ID = 'favorites';
export const FAVORITE_FOLDER = { id: FAVORITE_FOLDER_ID, name: 'お気に入り', color: '#c98a12', smart: true };

export const DEFAULT_FOLDERS = [
  { id: 'dry-cabinet', name: '防湿庫', color: '#4b7bab', smart: false },
  { id: 'camera-bag', name: 'カメラバッグ', color: '#8a6d3b', smart: false },
  { id: 'home', name: '自宅', color: '#5c7a5c', smart: false },
  { id: 'studio', name: 'スタジオ', color: '#7a5c7a', smart: false },
];

/** デッキ（持ち出しセット）のプリセット名。ワンタップで空のデッキを作れる */
export const DECK_PRESETS = [
  { id: 'interview', name: '取材用' },
  { id: 'travel-large', name: '旅行用大' },
  { id: 'travel-small', name: '旅行用小' },
];

export const SORT_MODES = [
  { id: 'updated', name: '更新順' },
  { id: 'name', name: '名前順' },
  { id: 'price-desc', name: '価格が高い順' },
  { id: 'qty', name: '点数の多い順' },
];

/* ---------------- 小さな道具 ---------------- */

let seq = 0;
/** アイテム・デッキ・フォルダのID（同じミリ秒に続けて作っても重ならない） */
export function uid(prefix = 'i') {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function clampQty(value, fallback = 1) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(999, n));
}

export function clampPrice(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(99_999_999, n));
}

/** JAN のチェックディジット（モジュラス10/ウェイト3） */
export function calcCheckDigit(first12) {
  const d = String(first12);
  if (!/^\d{12}$/.test(d)) throw new Error('先頭12桁の数字を渡してください');
  let sum = 0;
  for (let i = 0; i < 12; i += 1) sum += Number(d[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

/** 全角数字・空白・ハイフンを落とす */
export function normalizeJAN(value) {
  return String(value ?? '')
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[\s\-‐-―ー]/g, '');
}

/** 13桁JANとして妥当か（数字・チェックディジット） */
export function isValidJAN(value) {
  const d = normalizeJAN(value);
  return /^\d{13}$/.test(d) && calcCheckDigit(d.slice(0, 12)) === Number(d[12]);
}

/** 13桁のJANを作る（仮データ・テスト用。実在の商品を保証しない） */
export function buildJAN(first12) {
  const d = String(first12).padStart(12, '0').slice(0, 12);
  return `${d}${calcCheckDigit(d)}`;
}

/** 検索用の文字列（全角英数→半角、小文字、カタカナ→ひらがな） */
export function normalizeSearchText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export function searchTokens(query) {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

function isDigitalToken(token) {
  return /^\d{2,13}$/.test(token);
}

function matchesAllTokens(tokens, hay, jan = '') {
  for (const t of tokens) {
    if (hay.includes(t)) continue;
    if (isDigitalToken(t) && jan.includes(t)) continue;
    return false;
  }
  return true;
}

function text(value) {
  return String(value ?? '').trim();
}

export function normalizeImageUrl(value) {
  const s = text(value);
  if (!s) return '';
  return /^https?:\/\/[^\s]+$/i.test(s) ? s : '';
}

/* ---------------- 機材（アイテム） ---------------- */

/** 新規機材（足りない項目は初期値で補う） */
export function createItem(partial = {}, { now = new Date().toISOString() } = {}) {
  const folderId = text(partial.folderId);
  const category = categoryName(partial.category);
  // マウントはボディとレンズだけ推定する（フィルター等の型番を拾わない）
  const mountable = category === 'ボディ' || category === 'レンズ';
  return {
    id: text(partial.id) || uid('i'),
    name: text(partial.name),
    maker: text(partial.maker),
    category,
    model: text(partial.model),
    mount: normalizeMount(partial.mount) || (mountable ? inferMount({ ...partial, category }) : ''),
    jan: normalizeJAN(partial.jan || ''),
    price: clampPrice(partial.price),
    qty: clampQty(partial.qty, 1),
    serial: text(partial.serial),
    memo: text(partial.memo),
    folderId: folderId || DEFAULT_FOLDERS[0].id,
    favorite: partial.favorite === true,
    need: partial.need === true,
    imageUrl: normalizeImageUrl(partial.imageUrl),
    createdAt: text(partial.createdAt) || now,
    updatedAt: text(partial.updatedAt) || now,
  };
}

/** 機材1点の金額（価格が未設定なら0として数える） */
export function itemValue(item) {
  const price = Number(item?.price);
  const qty = Number(item?.qty);
  if (!Number.isFinite(price) || !Number.isFinite(qty)) return 0;
  return Math.max(0, Math.round(price)) * Math.max(0, Math.trunc(qty));
}

/** 保有機材のまとめ（種類・点数・総額） */
export function stockSummary(items = []) {
  const list = Array.isArray(items) ? items : [];
  let qty = 0;
  let value = 0;
  let priced = 0;
  for (const item of list) {
    qty += Math.max(0, Math.trunc(Number(item?.qty) || 0));
    const p = Number(item?.price);
    if (Number.isFinite(p) && p > 0) priced += 1;
    value += itemValue(item);
  }
  return { kinds: list.length, qty, value, priced };
}

/** カテゴリ別の金額と点数（金額の多い順。同額はカテゴリの並び順） */
export function categoryTotals(items = []) {
  const list = Array.isArray(items) ? items : [];
  const map = new Map();
  for (const item of list) {
    const name = categoryName(item?.category);
    const row = map.get(name) || { name, value: 0, qty: 0, kinds: 0 };
    row.value += itemValue(item);
    row.qty += Math.max(0, Math.trunc(Number(item?.qty) || 0));
    row.kinds += 1;
    map.set(name, row);
  }
  const order = new Map(CATEGORY_NAMES.map((name, index) => [name, index]));
  return [...map.values()].sort((a, b) => b.value - a.value || (order.get(a.name) ?? 99) - (order.get(b.name) ?? 99));
}

/** メーカー別の金額と点数（金額の多い順） */
export function makerTotals(items = []) {
  const list = Array.isArray(items) ? items : [];
  const map = new Map();
  for (const item of list) {
    const name = text(item?.maker) || 'メーカー未設定';
    const row = map.get(name) || { name, value: 0, qty: 0, kinds: 0 };
    row.value += itemValue(item);
    row.qty += Math.max(0, Math.trunc(Number(item?.qty) || 0));
    row.kinds += 1;
    map.set(name, row);
  }
  return [...map.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'ja'));
}

/** 棒グラフの割合（一番大きい項目を 100% に。0 のときは空） */
export function barPercents(rows = []) {
  const max = Math.max(0, ...rows.map((row) => Number(row.value) || 0));
  if (!max) return rows.map(() => 0);
  return rows.map((row) => Math.max(row.value > 0 ? 2 : 0, Math.round(((Number(row.value) || 0) / max) * 100)));
}

/** 画面に出す短いフォルダ名（お気に入りは仮想フォルダ） */
export function folderLabel(folders = [], id = '') {
  if (id === FAVORITE_FOLDER_ID) return FAVORITE_FOLDER.name;
  return folders.find((f) => f.id === id)?.name || '未設定';
}

/** フォルダを安全な形に整える（名前の重複はそのまま許す。IDだけ一意にする） */
export function normalizeFolders(value) {
  const list = Array.isArray(value) ? value : [];
  const seen = new Set();
  const out = [];
  for (const folder of list) {
    const id = text(folder?.id);
    const name = text(folder?.name);
    if (!id || !name || seen.has(id) || id === FAVORITE_FOLDER_ID) continue;
    seen.add(id);
    const color = /^#[0-9a-f]{6}$/i.test(text(folder?.color)) ? text(folder.color) : '#4b7bab';
    out.push({ id, name, color, smart: false });
  }
  return out.length ? out : DEFAULT_FOLDERS.map((f) => ({ ...f }));
}

/** お気に入り・保管場所・買うもので絞り、並べ替える */
export function filterItems(items = [], {
  folderId = '', q = '', category = '', need = false, favorite = false, sort = 'updated',
} = {}) {
  const tokens = searchTokens(q);
  const list = (Array.isArray(items) ? items : []).filter((item) => {
    if (folderId === FAVORITE_FOLDER_ID) {
      if (item.favorite !== true) return false;
    } else if (folderId && item.folderId !== folderId) {
      return false;
    }
    if (category && categoryName(item.category) !== categoryName(category)) return false;
    if (need && item.need !== true) return false;
    if (favorite && item.favorite !== true) return false;
    if (!tokens.length) return true;
    const hay = normalizeSearchText([
      item.name, item.maker, item.model, item.category, item.serial,
    ].join(' '));
    return matchesAllTokens(tokens, hay, normalizeJAN(item.jan));
  });
  return sortItems(list, sort);
}

export function sortItems(items = [], mode = 'updated') {
  const list = [...(Array.isArray(items) ? items : [])];
  const byName = (a, b) => `${a.maker} ${a.name}`.localeCompare(`${b.maker} ${b.name}`, 'ja');
  switch (mode) {
    case 'name': return list.sort(byName);
    case 'price-desc': return list.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0) || byName(a, b));
    case 'qty': return list.sort((a, b) => (Number(b.qty) || 0) - (Number(a.qty) || 0) || byName(a, b));
    default:
      return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || byName(a, b));
  }
}

/** 同じJANの機材（別フォルダも含む） */
export function itemsByJAN(items = [], jan = '') {
  const d = normalizeJAN(jan);
  if (!d) return [];
  return (Array.isArray(items) ? items : []).filter((item) => normalizeJAN(item.jan) === d);
}

/**
 * 読み取ったJANの照合結果。
 * registered / catalog / unknown / invalid の4種類だけを返す。
 */
export function classifyJAN(jan, { items = [], dict = [] } = {}) {
  const d = normalizeJAN(jan);
  if (!/^\d{13}$/.test(d)) return { kind: 'invalid', jan: d, message: '13桁のJANを入力してください' };
  if (!isValidJAN(d)) return { kind: 'invalid', jan: d, message: 'JANのチェックディジットが合いません' };
  const owned = (Array.isArray(items) ? items : []).find((item) => normalizeJAN(item.jan) === d);
  if (owned) return { kind: 'registered', jan: d, item: owned };
  const entry = (Array.isArray(dict) ? dict : []).find((row) => row.jan === d);
  if (entry) return { kind: 'catalog', jan: d, entry };
  return { kind: 'unknown', jan: d, message: 'カタログに無いJANです' };
}

/** 買うもの（要補充）の一覧 */
export function needList(items = []) {
  return sortItems((Array.isArray(items) ? items : []).filter((item) => item.need === true), 'name');
}

/* ---------------- 金額の表示 ---------------- */

export function formatYen(value) {
  const n = Math.round(Number(value) || 0);
  return `¥${n.toLocaleString('ja-JP')}`;
}

/** 金額の表示（隠す設定のときは ¥***,***） */
export function formatMoney(value, { masked = false } = {}) {
  return masked ? '¥***,***' : formatYen(value);
}

export function formatCount(value, unit = '点') {
  return `${Math.max(0, Math.trunc(Number(value) || 0)).toLocaleString('ja-JP')}${unit}`;
}

/* ---------------- 状態（保存するもの全部） ---------------- */

export function blankState(now = new Date().toISOString()) {
  return {
    version: APP_VERSION,
    items: [],
    folders: DEFAULT_FOLDERS.map((f) => ({ ...f })),
    decks: [],
    settings: {
      theme: 'auto',
      maskAmounts: false,
      sort: 'updated',
      currentFolder: '',
    },
    updatedAt: now,
  };
}

/** 読み込んだ状態を安全な形に整える（壊れた値・古い版でも起動できる） */
export function normalizeState(raw, now = new Date().toISOString()) {
  if (!raw || typeof raw !== 'object') return blankState(now);
  const base = blankState(now);
  const folders = normalizeFolders(raw.folders);
  const folderIds = new Set(folders.map((f) => f.id));
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .filter((item) => item && text(item.name))
    .map((item) => {
      const next = createItem(item, { now });
      if (!folderIds.has(next.folderId)) next.folderId = folders[0].id;
      return next;
    });
  const itemIds = new Set(items.map((item) => item.id));
  const decks = (Array.isArray(raw.decks) ? raw.decks : [])
    .filter((deck) => deck && text(deck.name))
    .map((deck) => {
      const entries = (Array.isArray(deck.entries) ? deck.entries : [])
        .filter((entry) => entry && itemIds.has(text(entry.itemId)))
        .map((entry) => ({ itemId: text(entry.itemId), qty: clampQty(entry.qty, 1) }))
        .filter((entry) => entry.qty > 0);
      const ids = new Set(entries.map((entry) => entry.itemId));
      const checked = [...new Set((Array.isArray(deck.checked) ? deck.checked : []).map(text))]
        .filter((id) => ids.has(id));
      return {
        id: text(deck.id) || uid('d'),
        name: text(deck.name),
        presetId: text(deck.presetId),
        entries,
        checked,
        memo: text(deck.memo),
        createdAt: text(deck.createdAt) || now,
        updatedAt: text(deck.updatedAt) || now,
      };
    });
  const settings = {
    ...base.settings,
    ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}),
  };
  settings.theme = ['light', 'dark', 'auto'].includes(settings.theme) ? settings.theme : 'auto';
  settings.sort = SORT_MODES.some((m) => m.id === settings.sort) ? settings.sort : 'updated';
  settings.maskAmounts = settings.maskAmounts === true;
  settings.currentFolder = text(settings.currentFolder);
  if (settings.currentFolder && settings.currentFolder !== FAVORITE_FOLDER_ID && !folderIds.has(settings.currentFolder)) {
    settings.currentFolder = '';
  }
  return {
    version: APP_VERSION,
    items,
    folders,
    decks,
    settings,
    updatedAt: text(raw.updatedAt) || now,
  };
}

/** JSONバックアップ（人が読める形・版つき） */
export function exportState(state, { now = new Date() } = {}) {
  const clean = normalizeState(state, now.toISOString());
  return JSON.stringify({
    app: 'camera-gear-manager',
    appName: APP_NAME,
    version: clean.version,
    exportedAt: now.toISOString(),
    items: clean.items,
    folders: clean.folders,
    decks: clean.decks,
    settings: clean.settings,
  }, null, 2);
}

/**
 * バックアップ文字列を読む。
 * 形が違う・壊れているときは例外（手元のデータを置き換えない）。
 */
export function importState(textValue) {
  let data;
  try {
    data = JSON.parse(String(textValue ?? ''));
  } catch {
    throw new Error('バックアップの形式が読めません');
  }
  if (!data || typeof data !== 'object' || data.app !== 'camera-gear-manager' || !Array.isArray(data.items)) {
    throw new Error('カメリコのバックアップではありません');
  }
  return normalizeState(data);
}

/** 2つのバックアップをまとめる（同じIDは新しく更新されたほうを残す） */
export function mergeStates(local, incoming) {
  const a = normalizeState(local);
  const b = normalizeState(incoming);
  const items = new Map(a.items.map((item) => [item.id, item]));
  for (const item of b.items) {
    const current = items.get(item.id);
    if (!current || String(item.updatedAt) >= String(current.updatedAt)) items.set(item.id, item);
  }
  const folders = new Map(a.folders.map((f) => [f.id, f]));
  for (const folder of b.folders) if (!folders.has(folder.id)) folders.set(folder.id, folder);
  const decks = new Map(a.decks.map((d) => [d.id, d]));
  for (const deck of b.decks) {
    const current = decks.get(deck.id);
    if (!current || String(deck.updatedAt) >= String(current.updatedAt)) decks.set(deck.id, deck);
  }
  return normalizeState({
    ...a,
    items: [...items.values()],
    folders: [...folders.values()],
    decks: [...decks.values()],
    updatedAt: new Date().toISOString(),
  });
}

/** CSV（Excelで文字化けしないよう先頭にBOMを付ける） */
export function stateToCSV(items = []) {
  const header = ['メーカー', '商品名', 'カテゴリ', '型番', 'JAN', '価格', '数量', '金額', '保管場所', 'シリアル', 'メモ'];
  const esc = (value) => {
    const s = String(value ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = (Array.isArray(items) ? items : []).map((item) => [
    item.maker, item.name, categoryName(item.category), item.model, item.jan,
    item.price ?? '', item.qty, itemValue(item), folderLabel([], item.folderId),
    item.serial, item.memo,
  ].map(esc).join(','));
  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
}

/* ---------------- 保存（localStorage + IndexedDB） ---------------- */

export const IDB_NAME = 'camera-gear-manager';
export const IDB_STORE = 'kv';

/** テスト・node からも使える保存先。storage / idb は差し替えられる */
export function createStore({
  storage = typeof localStorage !== 'undefined' ? localStorage : null,
  idb = typeof indexedDB !== 'undefined' ? indexedDB : null,
  key = STORAGE_KEY,
} = {}) {
  let memory = null;
  let dbPromise = null;

  function openDb() {
    if (!idb) return Promise.resolve(null);
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      let req;
      try {
        req = idb.open(IDB_NAME, 1);
      } catch {
        resolve(null);
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    });
    return dbPromise;
  }

  async function idbGet() {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbPut(value) {
    const db = await openDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  function readLocal() {
    if (!storage) return memory;
    try {
      return storage.getItem(key);
    } catch {
      return memory;
    }
  }

  function writeLocal(value) {
    memory = value;
    if (!storage) return;
    try {
      storage.setItem(key, value);
    } catch {
      /* 容量超過などは無視（IndexedDBに残る） */
    }
  }

  return {
    /** 起動時: localStorage → IndexedDB の順で読む */
    async load(now = new Date().toISOString()) {
      const local = readLocal();
      if (local) {
        try {
          return normalizeState(JSON.parse(local), now);
        } catch {
          /* 壊れていたらIndexedDBを見る */
        }
      }
      const stored = await idbGet();
      if (stored) {
        try {
          writeLocal(stored);
          return normalizeState(JSON.parse(stored), now);
        } catch {
          /* 壊れていたら空で始める */
        }
      }
      return blankState(now);
    },
    /** 保存（localStorage は即時、IndexedDB は裏で） */
    save(state, { now = new Date().toISOString() } = {}) {
      const next = { ...state, version: APP_VERSION, updatedAt: now };
      const json = JSON.stringify(next);
      writeLocal(json);
      idbPut(json);
      return next;
    },
    clear() {
      memory = null;
      if (storage) {
        try {
          storage.removeItem(key);
        } catch {
          /* 消せなくても続ける */
        }
      }
      return idbPut('');
    },
    /** テスト用に中身を見る */
    peek() {
      return readLocal();
    },
  };
}
