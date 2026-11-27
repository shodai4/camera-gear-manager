// 内蔵カタログ（JAN辞書）の組み立てと、メーカー ＞ シリーズのまとめ。
// data/jan-part-*.js を足すだけで件数が増える。差し替えも同じ形でよい。
//
// data/jan-part-1.js は 11要素の配列（[JAN, 商品名, メーカー, カテゴリ, 規格, サイズ,
// 型番, 出典, シリーズ, キーワード, 価格]）。以前の {jan, name, ...} の object も読める。
import { RAW } from './data/jan-part-1.js';
import { categoryName, createItem, normalizeJAN, normalizeSearchText, searchTokens } from './core.js';
import { inferMount } from './mount.js';

const PARTS = [RAW];

/** 収録データが仮データか（実データに差し替えたら false にする） */
export const CATALOG_PROVISIONAL = false;

/** メーカー名が空のときのまとめ先（推測でメーカーを埋めない） */
export const UNKNOWN_MAKER = 'その他';

function text(value) {
  return String(value ?? '').trim();
}

/**
 * 1件を安全な形に整える。
 * - 配列（11要素）と object の両方を受ける
 * - メーカーが空 → 「その他」
 * - シリーズが空 → 「その他（カテゴリ）」にまとめる（1つの巨大な塊にしない）
 * - 価格が 0・不明 → null（推測で埋めない）
 */
export function normalizeEntry(row) {
  let jan;
  let name;
  let maker;
  let category;
  let spec;
  let size;
  let model;
  let series;
  let keywords;
  let price;
  if (Array.isArray(row)) {
    [jan, name, maker, category, spec, size, model, series, keywords, price] = [
      row[0], row[1], row[2], row[3], row[4], row[5], row[6], row[8], row[9], row[10],
    ];
  } else if (row && typeof row === 'object') {
    ({ jan, name, maker, category, spec, size, model, series, keywords, price } = row);
    if (model === undefined) model = row.modelNo;
  } else {
    return null;
  }

  const code = normalizeJAN(jan);
  const title = text(name);
  if (!/^\d{13}$/.test(code) || !title) return null;
  const categoryNameValue = categoryName(category);
  return {
    jan: code,
    maker: text(maker) || UNKNOWN_MAKER,
    series: text(series) || `その他（${categoryNameValue}）`,
    name: title,
    category: categoryNameValue,
    spec: text(spec),
    size: text(size),
    model: text(model),
    keywords: text(keywords),
    price: Number.isFinite(Number(price)) && Number(price) > 0 ? Math.round(Number(price)) : null,
  };
}

/** 同じJANが複数あれば最初の1件だけ使う（辞書の重複で件数が水増しされないように） */
export const JAN_DICTIONARY = (() => {
  const seen = new Set();
  const out = [];
  for (const part of PARTS) {
    for (const row of Array.isArray(part) ? part : []) {
      const entry = normalizeEntry(row);
      if (!entry || seen.has(entry.jan)) continue;
      seen.add(entry.jan);
      out.push(entry);
    }
  }
  return out;
})();

const collator = new Intl.Collator('ja');

/** 既定の辞書のツリーは一度だけ作って使い回す（3,000件を毎回組み直さない） */
let defaultTreeCache = null;

/** JAN一致（完全一致のみ。部分一致では引かない） */
export function lookupJAN(jan, dict = JAN_DICTIONARY) {
  const d = normalizeJAN(jan);
  if (!d) return null;
  return (Array.isArray(dict) ? dict : []).find((entry) => entry.jan === d) || null;
}

/** カタログの件数（設定画面の表示） */
export function catalogCount(dict = JAN_DICTIONARY) {
  return Array.isArray(dict) ? dict.length : 0;
}

/**
 * メーカー ＞ シリーズの入れ子（五十音順・右端に件数）。
 * シリーズが空の商品は normalizeEntry が「その他（カテゴリ）」に寄せている。
 */
export function catalogTree(dict = JAN_DICTIONARY) {
  if (dict === JAN_DICTIONARY && defaultTreeCache) return defaultTreeCache;
  const makers = new Map();
  for (const entry of Array.isArray(dict) ? dict : []) {
    const maker = entry.maker || UNKNOWN_MAKER;
    const series = entry.series || 'その他';
    if (!makers.has(maker)) makers.set(maker, { name: maker, count: 0, series: new Map() });
    const node = makers.get(maker);
    node.count += 1;
    if (!node.series.has(series)) node.series.set(series, { name: series, count: 0, items: [] });
    const group = node.series.get(series);
    group.count += 1;
    group.items.push(entry);
  }
  const result = [...makers.values()]
    .map((maker) => ({
      name: maker.name,
      count: maker.count,
      series: [...maker.series.values()]
        .map((group) => ({
          name: group.name,
          count: group.count,
          items: [...group.items].sort((a, b) => collator.compare(a.name, b.name)),
        }))
        .sort((a, b) => collator.compare(a.name, b.name)),
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
  if (dict === JAN_DICTIONARY) defaultTreeCache = result;
  return result;
}

/** カタログの検索（商品名・メーカー・シリーズ・型番・規格・キーワード・JAN。空白区切りはAND） */
export function searchCatalog(dict = JAN_DICTIONARY, query = '', { limit = 80 } = {}) {
  const tokens = searchTokens(query);
  const list = Array.isArray(dict) ? dict : [];
  if (!tokens.length) return list.slice(0, limit);
  const out = [];
  for (const entry of list) {
    const hay = normalizeSearchText(
      [entry.name, entry.maker, entry.series, entry.model, entry.spec, entry.size, entry.keywords, entry.category].join(' '),
    );
    let ok = true;
    for (const token of tokens) {
      if (hay.includes(token)) continue;
      if (/^\d{2,13}$/.test(token) && entry.jan.includes(token)) continue;
      ok = false;
      break;
    }
    if (ok) out.push(entry);
    if (out.length >= limit) break;
  }
  return out;
}

/** カタログの商品を自分の機材にする（価格・JAN・型番・マウントを引き継ぐ。価格0は空のまま） */
export function catalogToItem(entry, { folderId, now } = {}) {
  return createItem({
    name: entry.name,
    maker: entry.maker === UNKNOWN_MAKER ? '' : entry.maker,
    category: entry.category,
    model: entry.model,
    mount: inferMount(entry),
    jan: entry.jan,
    price: entry.price ?? null,
    qty: 1,
    folderId,
  }, { now: now || new Date().toISOString() });
}

/** 検索結果の1行に出す補足（メーカー ・ シリーズ ・ 型番） */
export function catalogSubline(entry) {
  return [entry.maker, entry.series, entry.model].filter(Boolean).join(' ・ ');
}
