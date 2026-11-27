// 通販サイトへの検索リンク（Amazon・楽天市場・Yahoo!）
// カタログの商品をタップしたときの詳細シートで使う。
// ・検索語はJANを最優先（最も正確）。JANが無ければメーカー＋商品名＋型番。
// ・アフィリエイトIDは下の1か所にまとめてある（空のままなら普通の検索URL）。
// ・DOMに触れないので node --test から検証できる。
import { normalizeJAN } from './core.js';

/**
 * アフィリエイト設定（1か所に集約）。
 *
 * - amazonTag          … AmazonアソシエイトのトラッキングID（例: "shodai4-22"）
 * - rakutenAffiliateId … 楽天アフィリエイトのID（サイト単位。例: "1234abcd.5678efgh"）
 * - yahooSid / yahooPid … Yahoo!ショッピング（バリューコマース）の sid / pid
 *
 * 空文字のままなら、どのリンクも「普通の検索URL」になる（成果は付かないが壊れない）。
 * カメリコをASPに登録したら、ここだけを書き換えればアプリ全体に反映される。
 */
export const SHOP_AFFILIATE_CONFIG = {
  amazonTag: '',
  rakutenAffiliateId: '',
  yahooSid: '',
  yahooPid: '',
};

/** Amazonアソシエイトのホスト（日本） */
export const AMAZON_HOST = 'www.amazon.co.jp';

/** 各ショップの表示名 */
export const SHOPS = [
  { id: 'amazon', label: 'Amazon' },
  { id: 'rakuten', label: '楽天市場' },
  { id: 'yahoo', label: 'Yahoo!' },
];

function text(value) {
  return String(value == null ? '' : value).trim();
}

/**
 * 検索語を決める。JANがあればJANを最優先（最も正確）、無ければ
 * メーカー名＋商品名＋型番を空白でつなぐ（商品名に入っている語は重ねない）。
 */
export function buildSearchQuery(entry = {}) {
  const jan = normalizeJAN(entry.jan);
  if (/^\d{8,14}$/.test(jan)) return jan;
  const name = text(entry.name);
  const maker = text(entry.maker);
  const model = text(entry.model);
  const parts = [];
  if (maker && !name.includes(maker)) parts.push(maker);
  if (name) parts.push(name);
  if (model && !name.includes(model)) parts.push(model);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** ショップIDごとの「素の検索URL」（アフィリエイト加工前） */
export function plainSearchUrl(shop, query) {
  const q = text(query);
  if (!q) return '';
  const enc = encodeURIComponent(q);
  if (shop === 'amazon') return `https://${AMAZON_HOST}/s?k=${enc}`;
  if (shop === 'rakuten') return `https://search.rakuten.co.jp/search/mall/${enc}/`;
  if (shop === 'yahoo') return `https://shopping.yahoo.co.jp/search?p=${enc}`;
  return '';
}

/**
 * アフィリエイト設定を適用したURLを返す（設定が空なら素の検索URL）。
 * 楽天はハイブリッドURL、Yahoo!はバリューコマースのリファラルで包む。
 */
export function applyAffiliate(shop, url, config = SHOP_AFFILIATE_CONFIG) {
  const base = text(url);
  if (!base) return '';
  const c = config || {};
  if (shop === 'amazon') {
    const tag = text(c.amazonTag);
    if (!tag) return base;
    const glue = base.includes('?') ? '&' : '?';
    return `${base}${glue}tag=${encodeURIComponent(tag)}`;
  }
  if (shop === 'rakuten') {
    const id = text(c.rakutenAffiliateId);
    if (!id) return base;
    return `https://hb.afl.rakuten.co.jp/hgc/${encodeURIComponent(id)}/?pc=${encodeURIComponent(base)}&link_type=hybrid_url`;
  }
  if (shop === 'yahoo') {
    const sid = text(c.yahooSid);
    const pid = text(c.yahooPid);
    if (!sid || !pid) return base;
    return `https://ck.jp.ap.valuecommerce.com/servlet/referral?sid=${encodeURIComponent(sid)}&pid=${encodeURIComponent(pid)}&vc_url=${encodeURIComponent(base)}`;
  }
  return base;
}

/**
 * 商品1件についての通販検索リンク一式。
 * 検索語が作れない（JANも名前も無い）ときは空配列。
 * @returns {Array<{id:string, label:string, url:string, query:string}>}
 */
export function shopSearchLinks(entry = {}, config = SHOP_AFFILIATE_CONFIG) {
  const query = buildSearchQuery(entry);
  if (!query) return [];
  return SHOPS
    .map((shop) => ({
      id: shop.id,
      label: shop.label,
      query,
      url: applyAffiliate(shop.id, plainSearchUrl(shop.id, query), config),
    }))
    .filter((link) => link.url);
}

/** 詳細シートに出す「商品の基本情報」（空の項目は出さない） */
export function productMetaRows(entry = {}) {
  const rows = [];
  const add = (label, value) => {
    const v = text(value);
    if (v) rows.push({ label, value: v });
  };
  add('メーカー', entry.maker);
  add('シリーズ', entry.series);
  add('型番', entry.model);
  add('規格', entry.spec);
  add('サイズ', entry.size);
  add('カテゴリ', entry.category);
  add('JAN', normalizeJAN(entry.jan));
  return rows;
}

/** 検索に使った語の説明（JAN検索か商品名検索か） */
export function describeSearchQuery(entry = {}) {
  const query = buildSearchQuery(entry);
  if (!query) return '';
  const jan = normalizeJAN(entry.jan);
  return /^\d{8,14}$/.test(jan) ? `JAN ${query} で検索` : `「${query}」で検索`;
}
