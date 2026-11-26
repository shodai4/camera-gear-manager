import test from 'node:test';
import assert from 'node:assert/strict';
import { createItem } from '../core.js';
import {
  addEntry, checkAll, createDeck, deckHeadline, deckProgressLabel, deckRows, deckStateNote,
  deckSummary, duplicateDeck, nextDeckName, removeEntry, removeItemFromDecks, renameDeck,
  resetChecks, setEntryQty, toggleChecked,
} from '../deck.js';

const NOW = '2026-11-27T03:00:00.000Z';

function items() {
  return [
    createItem({ id: 'body', name: 'α7 IV ボディ', maker: 'ソニー', price: 298000, qty: 1 }),
    createItem({ id: 'lens', name: 'FE 24-70mm F2.8 GM II', maker: 'ソニー', price: 320000, qty: 1 }),
    createItem({ id: 'sd', name: 'SDXC 128GB', maker: 'サンディスク', price: 9800, qty: 3 }),
    createItem({ id: 'tripod', name: 'Befree 三脚', maker: 'マンフロット', price: 58000, qty: 1 }),
  ];
}

function sampleDeck() {
  return createDeck({
    name: '取材用',
    presetId: 'interview',
    entries: [{ itemId: 'body', qty: 1 }, { itemId: 'lens', qty: 1 }, { itemId: 'sd', qty: 2 }],
  }, { now: NOW });
}

test('デッキを作ると名前・中身・チェックが整う', () => {
  const deck = sampleDeck();
  assert.equal(deck.name, '取材用');
  assert.equal(deck.entries.length, 3);
  assert.deepEqual(deck.checked, []);
  assert.equal(createDeck({ name: '空' }).entries.length, 0);
  const dup = createDeck({ name: '重複', entries: [{ itemId: 'body', qty: 1 }, { itemId: 'body', qty: 2 }] });
  assert.deepEqual(dup.entries, [{ itemId: 'body', qty: 1 }]);
});

test('機材を入れると数量が増え、決め直し・削除ができる', () => {
  let deck = createDeck({ name: '旅行' }, { now: NOW });
  deck = addEntry(deck, 'body', 1, { now: NOW });
  deck = addEntry(deck, 'body', 1, { now: NOW });
  deck = addEntry(deck, 'sd', 3, { now: NOW });
  assert.deepEqual(deck.entries, [{ itemId: 'body', qty: 2 }, { itemId: 'sd', qty: 3 }]);
  deck = setEntryQty(deck, 'sd', 1, { now: NOW });
  assert.equal(deck.entries.find((entry) => entry.itemId === 'sd').qty, 1);
  deck = removeEntry(deck, 'body', { now: NOW });
  assert.deepEqual(deck.entries, [{ itemId: 'sd', qty: 1 }]);
  assert.equal(addEntry(deck, '', 1).entries.length, 1);
});

test('合計金額は価格×必要数量、点数も必要数量で数える', () => {
  const deck = sampleDeck();
  const summary = deckSummary(deck, items());
  assert.equal(summary.kinds, 3);
  assert.equal(summary.points, 4);
  assert.equal(summary.value, 298000 + 320000 + 9800 * 2);
  assert.equal(summary.total, 3);
  assert.equal(summary.progress, 0);
  assert.equal(summary.complete, false);
});

test('所持数を超える必要数量は over として示す（買い足しの目安）', () => {
  const deck = createDeck({ name: '取材', entries: [{ itemId: 'body', qty: 2 }, { itemId: 'sd', qty: 5 }] });
  const summary = deckSummary(deck, items());
  const body = summary.rows.find((row) => row.itemId === 'body');
  const sd = summary.rows.find((row) => row.itemId === 'sd');
  assert.equal(body.over, true);
  assert.equal(sd.over, true);
  assert.equal(summary.over, 2);
  assert.match(deckStateNote(deck, items()), /2件が所持数を超えています/);
});

test('消えた機材は missing として表示し、合計から外す', () => {
  const deck = createDeck({ name: '古い', entries: [{ itemId: 'gone', qty: 1 }, { itemId: 'body', qty: 1 }] });
  const summary = deckSummary(deck, items());
  assert.equal(summary.missing, 1);
  assert.equal(summary.value, 298000);
  assert.equal(summary.points, 1);
  assert.match(deckStateNote(deck, items()), /1件の機材が見つかりません/);
});

test('チェックリストは1つずつ進み、戻せて、全部チェックもできる', () => {
  let deck = sampleDeck();
  deck = toggleChecked(deck, 'body', { now: NOW });
  assert.deepEqual(deck.checked, ['body']);
  let summary = deckSummary(deck, items());
  assert.equal(summary.checked, 1);
  assert.equal(summary.progress, 33);
  deck = toggleChecked(deck, 'body', { now: NOW });
  assert.deepEqual(deck.checked, []);
  deck = checkAll(deck, { now: NOW });
  assert.equal(deckSummary(deck, items()).progress, 100);
  assert.equal(deckSummary(deck, items()).complete, true);
  deck = resetChecks(deck, { now: NOW });
  assert.deepEqual(deck.checked, []);
  assert.equal(deckSummary(deck, items()).progress, 0);
});

test('デッキから外した機材のチェックは残らない', () => {
  let deck = sampleDeck();
  deck = toggleChecked(deck, 'sd');
  deck = removeEntry(deck, 'sd');
  assert.deepEqual(deck.checked, []);
});

test('進み具合と見出しの文言', () => {
  let deck = sampleDeck();
  assert.equal(deckProgressLabel(deck, items()), '0 / 3 確認済み');
  deck = toggleChecked(deck, 'body');
  assert.equal(deckProgressLabel(deck, items()), '1 / 3 確認済み');
  assert.equal(deckHeadline(deck, items()), '取材用 ・ 4点 ・ 合計 ¥637,600');
  assert.equal(deckHeadline(deck, items(), { masked: true }), '取材用 ・ 4点 ・ 合計 ¥***,***');
  const empty = createDeck({ name: '空' });
  assert.equal(deckProgressLabel(empty, items()), '機材を追加してください');
});

test('名前を変える・複製する（複製はチェックを外す）', () => {
  let deck = sampleDeck();
  deck = toggleChecked(deck, 'body');
  deck = renameDeck(deck, '取材用（改）', { now: NOW });
  assert.equal(deck.name, '取材用（改）');
  assert.throws(() => renameDeck(deck, '   '), /デッキ名/);
  const copy = duplicateDeck(deck, { now: NOW });
  assert.notEqual(copy.id, deck.id);
  assert.equal(copy.name, '取材用（改） のコピー');
  assert.equal(copy.entries.length, 3);
  assert.deepEqual(copy.checked, []);
});

test('機材を消すと全デッキから外れる', () => {
  const decks = [sampleDeck(), createDeck({ name: '旅行', entries: [{ itemId: 'lens', qty: 1 }, { itemId: 'tripod', qty: 1 }] })];
  const next = removeItemFromDecks(decks, 'lens');
  assert.equal(next[0].entries.some((entry) => entry.itemId === 'lens'), false);
  assert.equal(next[1].entries.length, 1);
  assert.equal(next[1].entries[0].itemId, 'tripod');
});

test('nextDeckName は既存の名前と重ならない', () => {
  const decks = [{ name: '取材用' }, { name: '取材用 2' }];
  assert.equal(nextDeckName(decks, '取材用'), '取材用 3');
  assert.equal(nextDeckName(decks, '旅行用'), '旅行用');
});

test('deckRows は格納順を保ち、機材の実データを返す', () => {
  const deck = sampleDeck();
  const rows = deckRows(deck, items());
  assert.deepEqual(rows.map((row) => row.itemId), ['body', 'lens', 'sd']);
  assert.equal(rows[0].item.name, 'α7 IV ボディ');
  assert.equal(rows[2].qty, 2);
  assert.equal(rows[0].checked, false);
});
