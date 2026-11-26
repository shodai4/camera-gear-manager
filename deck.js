// デッキ（持ち出しセット）の中身と、出発前チェックリストの計算。
// DOM に触らないので node --test からそのまま試せる。
//
// デッキは「機材のID＋必要数量」を持つだけで、機材そのものは複製しない。
// 機材の価格や名前を直すと、デッキの合計金額もそのまま新しい値になる。
import { clampQty, formatCount, formatMoney, itemValue, uid } from './core.js';

/** 新しいデッキ（名前だけ必須） */
export function createDeck(partial = {}, { now = new Date().toISOString() } = {}) {
  const seen = new Set();
  const entries = (Array.isArray(partial.entries) ? partial.entries : [])
    .map((entry) => ({ itemId: String(entry?.itemId ?? ''), qty: clampQty(entry?.qty, 1) }))
    .filter((entry) => {
      if (!entry.itemId || entry.qty <= 0 || seen.has(entry.itemId)) return false;
      seen.add(entry.itemId);
      return true;
    });
  const ids = new Set(entries.map((entry) => entry.itemId));
  return {
    id: String(partial.id || '') || uid('d'),
    name: String(partial.name ?? '').trim(),
    presetId: String(partial.presetId ?? '').trim(),
    entries,
    checked: [...new Set((Array.isArray(partial.checked) ? partial.checked : []).map(String))]
      .filter((id) => ids.has(id)),
    memo: String(partial.memo ?? '').trim(),
    createdAt: String(partial.createdAt || '') || now,
    updatedAt: String(partial.updatedAt || '') || now,
  };
}

/** 名前を変える（空の名前は受け付けない） */
export function renameDeck(deck, name, { now = new Date().toISOString() } = {}) {
  const next = String(name ?? '').trim();
  if (!next) throw new Error('デッキ名を入れてください');
  return { ...deck, name: next, updatedAt: now };
}

/** 複製（チェックは外した状態で渡す。次の出発にそのまま使える） */
export function duplicateDeck(deck, { name = '', now = new Date().toISOString() } = {}) {
  const base = String(name ?? '').trim() || `${deck.name} のコピー`;
  return createDeck({
    name: base,
    presetId: deck.presetId,
    entries: deck.entries.map((entry) => ({ ...entry })),
    memo: deck.memo,
  }, { now });
}

/** 機材をデッキへ入れる（すでに入っていれば数量を足す） */
export function addEntry(deck, itemId, qty = 1, { now = new Date().toISOString() } = {}) {
  const id = String(itemId ?? '');
  const add = clampQty(qty, 1);
  if (!id || add <= 0) return deck;
  const entries = deck.entries.map((entry) => ({ ...entry }));
  const hit = entries.find((entry) => entry.itemId === id);
  if (hit) hit.qty = clampQty(hit.qty + add, hit.qty + add);
  else entries.push({ itemId: id, qty: add });
  return { ...deck, entries, updatedAt: now };
}

/** 必要数量を決め直す（0にするとデッキから外れる） */
export function setEntryQty(deck, itemId, qty, { now = new Date().toISOString() } = {}) {
  const id = String(itemId ?? '');
  const n = clampQty(qty, 0);
  const entries = deck.entries
    .map((entry) => (entry.itemId === id ? { ...entry, qty: n } : { ...entry }))
    .filter((entry) => entry.qty > 0);
  const allowed = new Set(entries.map((entry) => entry.itemId));
  return {
    ...deck,
    entries,
    checked: deck.checked.filter((checkedId) => allowed.has(checkedId)),
    updatedAt: now,
  };
}

/** デッキから外す */
export function removeEntry(deck, itemId, { now = new Date().toISOString() } = {}) {
  return setEntryQty(deck, itemId, 0, { now });
}

/** 機材が消えたときに、全デッキからその機材を外す */
export function removeItemFromDecks(decks = [], itemId, { now = new Date().toISOString() } = {}) {
  const id = String(itemId ?? '');
  return (Array.isArray(decks) ? decks : []).map((deck) => {
    if (!deck.entries.some((entry) => entry.itemId === id)) return deck;
    const entries = deck.entries.filter((entry) => entry.itemId !== id);
    return {
      ...deck,
      entries,
      checked: deck.checked.filter((checkedId) => checkedId !== id),
      updatedAt: now,
    };
  });
}

/**
 * デッキの中身を、機材の実データと突き合わせて並べる。
 * missing … 機材が消えている（表示はするが点数目安からは外す）
 * over    … 必要数量が所持数を超えている（買い足しの目安）
 */
export function deckRows(deck, items = []) {
  const map = new Map((Array.isArray(items) ? items : []).map((item) => [item.id, item]));
  return (deck?.entries || []).map((entry) => {
    const item = map.get(entry.itemId) || null;
    return {
      itemId: entry.itemId,
      qty: entry.qty,
      item,
      missing: !item,
      over: Boolean(item) && entry.qty > Math.max(0, Number(item.qty) || 0),
      checked: (deck.checked || []).includes(entry.itemId),
    };
  });
}

/** デッキの合計金額・合計点数・チェックの進み具合 */
export function deckSummary(deck, items = []) {
  const rows = deckRows(deck, items);
  let value = 0;
  let points = 0;
  let checked = 0;
  let available = 0;
  const counted = new Set();
  for (const row of rows) {
    if (!row.item) continue;
    points += row.qty;
    value += itemValue({ ...row.item, qty: row.qty });
    available += 1;
    if (row.checked) checked += 1;
    counted.add(row.itemId);
  }
  const total = rows.length;
  const progress = total ? Math.round((checked / total) * 100) : 0;
  return {
    rows,
    kinds: rows.length,
    points,
    value,
    checked,
    total,
    progress,
    complete: total > 0 && checked === total,
    empty: total === 0,
    missing: rows.filter((row) => row.missing).length,
    over: rows.filter((row) => row.over).length,
  };
}

/** 1行のチェックを切り替える（機材が消えている行は触らない） */
export function toggleChecked(deck, itemId, { now = new Date().toISOString() } = {}) {
  const id = String(itemId ?? '');
  if (!deck.entries.some((entry) => entry.itemId === id)) return deck;
  const checked = new Set(deck.checked);
  if (checked.has(id)) checked.delete(id);
  else checked.add(id);
  return { ...deck, checked: [...checked], updatedAt: now };
}

/** すべて未チェックに戻す（次の出発前に使い回す） */
export function resetChecks(deck, { now = new Date().toISOString() } = {}) {
  if (!deck.checked.length) return deck;
  return { ...deck, checked: [], updatedAt: now };
}

/** すべてチェックする（確認済みの付け忘れをまとめて埋める） */
export function checkAll(deck, { now = new Date().toISOString() } = {}) {
  const all = deck.entries.map((entry) => entry.itemId);
  if (all.length === deck.checked.length) return deck;
  return { ...deck, checked: all, updatedAt: now };
}

/** 一覧カードに出す1行（取材用 ・ 7点 ・ 合計 ¥684,000） */
export function deckHeadline(deck, items = [], { masked = false } = {}) {
  const s = deckSummary(deck, items);
  return `${deck.name} ・ ${formatCount(s.points)} ・ 合計 ${formatMoney(s.value, { masked })}`;
}

/** チェックの進み具合の表示（5 / 7 確認済み）。空のデッキは案内文 */
export function deckProgressLabel(deck, items = []) {
  const s = deckSummary(deck, items);
  if (s.empty) return '機材を追加してください';
  if (s.complete) return `全${s.total}点 確認済み`;
  return `${s.checked} / ${s.total} 確認済み`;
}

/** デッキ名の候補（プリセットと既にある名前は避ける） */
export function nextDeckName(decks = [], presetName = '新しいデッキ') {
  const names = new Set((Array.isArray(decks) ? decks : []).map((deck) => String(deck.name)));
  if (!names.has(presetName)) return presetName;
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${presetName} ${n}`;
    if (!names.has(candidate)) return candidate;
  }
  return `${presetName} ${Date.now().toString(36)}`;
}

/** 画面に出す短い状態（空・買い足し・そろっている） */
export function deckStateNote(deck, items = []) {
  const s = deckSummary(deck, items);
  if (s.empty) return '空';
  if (s.missing) return `${s.missing}件の機材が見つかりません`;
  if (s.over) return `${s.over}件が所持数を超えています`;
  return '';
}
