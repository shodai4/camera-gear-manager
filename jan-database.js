// 内蔵カタログ（JAN辞書）の組み立てと、メーカー ＞ シリーズのまとめ。
// data/jan-part-*.js を足すだけで件数が増える。差し替えも同じ形でよい。
//
// data/jan-part-*.js は 11要素の配列（[JAN, 商品名, メーカー, カテゴリ, 規格, サイズ,
// 型番, 出典, シリーズ, キーワード, 価格]）。以前の {jan, name, ...} の object も読める。
// JANが無い商品（型番・海外製品・メーカー直販など）は JAN を "" にすれば収録できる。
// パートを増やすときは、import を1行足して PARTS に並べるだけでよい。
// 1a〜1d は JANコードつきの辞書（約16,000件）を4つに分けたもの。2〜7 は JANなし／価格つきのカタログ。
// 7 はフィルム名機・オールドレンズ・生産完了デジタル名機。
import { RAW as RAW_PART_1A } from './data/jan-part-1a.js';
import { RAW as RAW_PART_1B } from './data/jan-part-1b.js';
import { RAW as RAW_PART_1C } from './data/jan-part-1c.js';
import { RAW as RAW_PART_1D } from './data/jan-part-1d.js';
import { RAW as RAW_PART_2 } from './data/jan-part-2.js';
import { RAW as RAW_PART_3 } from './data/jan-part-3.js';
import { RAW as RAW_PART_4 } from './data/jan-part-4.js';
import { RAW as RAW_PART_5 } from './data/jan-part-5.js';
import { RAW as RAW_PART_6 } from './data/jan-part-6.js';
import { RAW as RAW_PART_7 } from './data/jan-part-7.js';
import { categoryName, createItem, normalizeJAN, normalizeSearchText, searchTokens } from './core.js';
import { inferMount } from './mount.js';

const PARTS = [RAW_PART_1A, RAW_PART_1B, RAW_PART_1C, RAW_PART_1D, RAW_PART_2, RAW_PART_3, RAW_PART_4, RAW_PART_5, RAW_PART_6, RAW_PART_7];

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
 * - JANが無い（"" / null）商品も、商品名があれば収録する（JANは "" のまま）
 * - JANが入っているのに13桁でない・チェックディジットが合わない場合は捨てる（誤爆を防ぐ）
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

  const givenJAN = text(jan);
  const code = normalizeJAN(givenJAN);
  const title = text(name);
  if (!title) return null;
  if (givenJAN && !/^\d{13}$/.test(code)) return null;
  const categoryNameValue = categoryName(category);
  return {
    jan: /^\d{13}$/.test(code) ? code : '',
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

/**
 * カタログ1件を指すキー。
 * - JANがあればJAN（これまで通り）
 * - JANが無ければ「nojan:メーカー:型番（無ければ商品名）」
 * 画面の行・詳細シート・機材への追加はこのキーで受け渡す（JANが無くても同じ商品を引ける）。
 */
export function catalogKey(entry) {
  if (!entry) return '';
  const jan = normalizeJAN(entry.jan);
  if (/^\d{13}$/.test(jan)) return jan;
  const maker = text(entry.maker) || UNKNOWN_MAKER;
  const model = text(entry.model) || text(entry.name);
  return `nojan:${maker}:${model}`;
}

/** 同じJANが複数あれば最初の1件だけ使う（辞書の重複で件数が水増しされないように）。
 *  JANの無い商品は catalogKey（メーカー＋型番）で重複を防ぐ。 */
export const JAN_DICTIONARY = (() => {
  const seen = new Set();
  const out = [];
  for (const part of PARTS) {
    for (const row of Array.isArray(part) ? part : []) {
      const entry = normalizeEntry(row);
      if (!entry) continue;
      const key = catalogKey(entry);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(entry);
    }
  }
  return out;
})();

const collator = new Intl.Collator('ja');

/** 既定の辞書のツリーは一度だけ作って使い回す（3,000件を毎回組み直さない） */
let defaultTreeCache = null;

/** JAN一致（完全一致のみ。部分一致では引かない。JANの無い商品は引かない） */
export function lookupJAN(jan, dict = JAN_DICTIONARY) {
  const d = normalizeJAN(jan);
  if (!/^\d{13}$/.test(d)) return null;
  return (Array.isArray(dict) ? dict : []).find((entry) => entry.jan === d) || null;
}

/** カタログのキー（JAN または catalogKey）から1件を引く */
export function findCatalogEntry(key, dict = JAN_DICTIONARY) {
  const k = text(key);
  if (!k) return null;
  const list = Array.isArray(dict) ? dict : [];
  const jan = normalizeJAN(k);
  if (/^\d{13}$/.test(jan)) return list.find((entry) => entry.jan === jan) || null;
  return list.find((entry) => catalogKey(entry) === k) || null;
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

/**
 * 検索用の正規化文字列。2.5万件を毎回 normalizeSearchText に通すと重いので、
 * 1件ずつ entry._hay に覚えておき、2回目からは文字列の includes だけで済ませる。
 * （初回の検索で全件ぶんをまとめて作ると、最初の入力だけ数百ms待つことになるため、
 *   その回に触った件から順に作る＝入力のたびに少しずつ温まる）
 */
function haystackOf(entry) {
  if (entry._hay === undefined) {
    entry._hay = normalizeSearchText(
      [entry.name, entry.maker, entry.series, entry.model, entry.spec, entry.size, entry.keywords, entry.category].join(' '),
    );
  }
  return entry._hay;
}

/**
 * 検索用の文字列を裏で順に作っておく（画面の初期表示が終わってから呼ぶ）。
 * 2.5万件を一度に作ると最初の描画が固まるので、少しずつ区切って作る。
 * 戻り値は全部作り終わったときに解決する Promise。
 */
export function warmSearchCache({
  dict = JAN_DICTIONARY,
  chunkSize = 1500,
  schedule = (fn) => setTimeout(fn, 0),
} = {}) {
  const list = Array.isArray(dict) ? dict : [];
  let index = 0;
  return new Promise((resolve) => {
    const step = () => {
      const end = Math.min(index + chunkSize, list.length);
      for (; index < end; index += 1) haystackOf(list[index]);
      if (index < list.length) schedule(step);
      else resolve(list.length);
    };
    if (!list.length) resolve(0);
    else step();
  });
}

/** カタログの検索（商品名・メーカー・シリーズ・型番・規格・キーワード・JAN。空白区切りはAND） */
export function searchCatalog(dict = JAN_DICTIONARY, query = '', { limit = 80 } = {}) {
  const tokens = searchTokens(query);
  const list = Array.isArray(dict) ? dict : [];
  if (!tokens.length) return list.slice(0, limit);
  const out = [];
  for (const entry of list) {
    const hay = haystackOf(entry);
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
  if (!entry) return null;
  // マウントはボディとレンズだけ（保護フィルター等の名前に「EOS R5」が入っていても拾わない）
  const mountable = entry.category === 'ボディ' || entry.category === 'レンズ';
  return createItem({
    name: entry.name,
    maker: entry.maker === UNKNOWN_MAKER ? '' : entry.maker,
    category: entry.category,
    model: entry.model,
    mount: mountable ? inferMount(entry) : '',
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

/** この商品と同じ機材をすでに持っているか（JANが無い商品は名前とメーカーで見る） */
export function countOwned(entry, items = []) {
  const list = Array.isArray(items) ? items : [];
  if (entry?.jan) return list.filter((item) => normalizeJAN(item.jan) === entry.jan).length;
  const name = normalizeSearchText(entry?.name);
  if (!name) return 0;
  const maker = normalizeSearchText(entry?.maker);
  return list.filter((item) => normalizeSearchText(item.name) === name
    && (!maker || normalizeSearchText(item.maker) === maker)).length;
}
