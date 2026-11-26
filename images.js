// 機材の写真（端末内だけ）と、JANからの商品画像取得。
//
// 写真は IndexedDB に置く（localStorage を太らせない）。外部へは送らない。
// 商品画像は楽天画像の中継サーバー（Cloudflare Workers）に JAN を渡して引く。
// 【決まり】JAN完全一致で返ってきた画像だけを使う。見つからないときは似た商品で補わない。

export const IMAGE_DB_NAME = 'camera-gear-images';
export const IMAGE_DB_VERSION = 1;
export const IMAGE_STORE = 'photos';
export const MAX_EDGE = 720;
export const JPEG_QUALITY = 0.72;

/** 長辺 maxEdge に収まる大きさ（拡大はしない） */
export function fitWithin(width, height, maxEdge = MAX_EDGE) {
  const w = Math.max(1, Math.round(Number(width) || 0));
  const h = Math.max(1, Math.round(Number(height) || 0));
  const max = Math.max(1, Math.round(Number(maxEdge) || MAX_EDGE));
  if (w <= max && h <= max) return { width: w, height: h };
  const scale = max / Math.max(w, h);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

let dbPromise = null;
function openImageDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('この端末では写真を保存できません'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IMAGE_DB_NAME, IMAGE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IMAGE_STORE)) db.createObjectStore(IMAGE_STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('写真の保存領域を開けませんでした'));
    };
  });
  return dbPromise;
}

function tx(mode, work) {
  return openImageDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(IMAGE_STORE, mode);
    const store = t.objectStore(IMAGE_STORE);
    let out = null;
    try {
      out = work(store);
    } catch (err) {
      reject(err);
      return;
    }
    t.oncomplete = () => resolve(out && typeof out === 'object' && 'result' in out ? out.result : out);
    t.onerror = () => reject(t.error || new Error('写真の保存に失敗しました'));
    t.onabort = () => reject(t.error || new Error('写真の保存を中断しました'));
  }));
}

export async function putPhoto(id, blob, meta = {}) {
  const key = String(id || '');
  if (!key) throw new Error('機材IDがありません');
  if (!blob) throw new Error('写真データがありません');
  await tx('readwrite', (store) => store.put({
    id: key,
    blob,
    width: Number(meta.width) || null,
    height: Number(meta.height) || null,
    bytes: Number(blob.size) || 0,
    updatedAt: new Date().toISOString(),
  }));
  return { id: key, bytes: Number(blob.size) || 0 };
}

export function getPhoto(id) {
  const key = String(id || '');
  if (!key) return Promise.resolve(null);
  return tx('readonly', (store) => store.get(key)).then((row) => row || null);
}

export function deletePhoto(id) {
  const key = String(id || '');
  if (!key) return Promise.resolve(false);
  return tx('readwrite', (store) => store.delete(key)).then(() => true);
}

export function listPhotos() {
  return tx('readonly', (store) => store.getAll()).then((rows) => (Array.isArray(rows) ? rows : []));
}

export function clearPhotos() {
  return tx('readwrite', (store) => store.clear()).then(() => true);
}

/** 選んだ画像を縮小して JPEG にする（端末内だけで処理） */
export async function compressImageFile(file, { maxEdge = MAX_EDGE, quality = JPEG_QUALITY } = {}) {
  if (!file) throw new Error('画像が選ばれていません');
  const bitmap = await new Promise((resolve, reject) => {
    if (typeof createImageBitmap === 'function') {
      createImageBitmap(file).then(resolve).catch(reject);
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('画像を読み込めませんでした'));
    };
    img.src = url;
  });
  const size = fitWithin(bitmap.width, bitmap.height, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  if (typeof bitmap.close === 'function') bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('写真を作れませんでした');
  return { blob, width: size.width, height: size.height, bytes: blob.size };
}

/* ---------------- JAN からの商品画像（楽天画像の中継サーバー） ---------------- */

/** みんなが共通で使う中継サーバー（workers/rakuten-image-proxy） */
export const DEFAULT_IMAGE_PROXY_URL = 'https://rakuten-image-proxy.shodai121ueda.workers.dev';

export function normalizeProxyUrl(value) {
  const s = String(value ?? '').trim().replace(/\/+$/, '');
  if (!s || !/^https?:\/\//i.test(s)) return '';
  return s;
}

export function resolveImageProxyUrl(settings = {}) {
  return normalizeProxyUrl(settings?.imageProxyUrl) || normalizeProxyUrl(DEFAULT_IMAGE_PROXY_URL);
}

export function imageProxyUrl(proxyBase, jan) {
  const base = normalizeProxyUrl(proxyBase);
  if (!base) return '';
  const code = String(jan ?? '').replace(/\s+/g, '');
  if (!code) return '';
  return `${base}/?jan=${encodeURIComponent(code)}`;
}

/** 中継サーバーの応答。JANが一致しない応答は使わない（似た商品で補わない） */
export function parseProxyProduct(payload, jan = '') {
  const wanted = String(jan ?? '').replace(/\s+/g, '');
  const echoed = String(payload?.jan ?? '').replace(/\s+/g, '');
  if (wanted && echoed && echoed !== wanted) return null;
  const raw = String(payload?.imageUrl ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  return {
    imageUrl: raw.replace(/^http:\/\//i, 'https://'),
    itemName: String(payload?.itemName ?? '').trim(),
    itemPrice: Number(payload?.itemPrice) || 0,
    itemUrl: String(payload?.itemUrl ?? '').trim(),
    shopName: String(payload?.shopName ?? '').trim(),
    source: String(payload?.source ?? '').trim(),
  };
}

export function describeProxyError(payload, status) {
  const code = String(payload?.error ?? '');
  const message = String(payload?.message ?? '');
  if (code === 'invalid_jan' || code === 'missing_jan') return message || 'JANコードを確認してください';
  if (code === 'image_not_found' || Number(status) === 404) return '商品画像が見つかりませんでした';
  if (code === 'rate_limited' || Number(status) === 429) return '画像取得が混み合っています（少し待って再試行）';
  if (code === 'not_configured') return '中継サーバーの設定が未完了です';
  if (Number(status) >= 500) return '中継サーバーに接続できませんでした';
  return message || `画像を取得できませんでした（HTTP ${status || '不明'}）`;
}

function proxyError(message, code, status) {
  const err = new Error(message);
  err.code = code;
  err.status = Number(status) || 0;
  return err;
}

export async function fetchProductViaProxy(jan, proxyBase, { fetchImpl } = {}) {
  const url = imageProxyUrl(proxyBase, jan);
  if (!url) throw proxyError('中継サーバーが未設定です', 'proxy_unset', 0);
  const doFetch = fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  if (!doFetch) throw new Error('この端末では画像を取得できません');
  let res;
  try {
    res = await doFetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw proxyError('通信できませんでした（オフラインを確認）', 'network', 0);
  }
  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }
  if (!res.ok || (payload && payload.error)) {
    throw proxyError(describeProxyError(payload, res.status), String(payload?.error || 'proxy_error'), res.status);
  }
  const product = parseProxyProduct(payload, jan);
  if (!product) throw proxyError('商品画像が見つかりませんでした', 'image_not_found', 404);
  return product;
}

/** 画像URLだけ要るとき */
export async function fetchProductImage(jan, options = {}) {
  const info = await fetchProductImageInfo(jan, options);
  return info.imageUrl;
}

/** JANから商品情報（画像・商品名・価格・商品ページ）を取る入口 */
export async function fetchProductImageInfo(jan, { proxyUrl = '', fetchImpl } = {}) {
  const code = String(jan ?? '').replace(/[\s-]/g, '');
  if (!/^\d{13}$/.test(code)) throw new Error('JANコードを13桁で入力してください');
  const proxy = normalizeProxyUrl(proxyUrl) || normalizeProxyUrl(DEFAULT_IMAGE_PROXY_URL);
  if (!proxy) throw new Error('画像取得の設定がありません');
  return fetchProductViaProxy(code, proxy, { fetchImpl });
}
