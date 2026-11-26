import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_FOLDERS, stockSummary } from '../core.js';
import { deckSummary } from '../deck.js';
import { buildSamples } from '../samples.js';

const samples = buildSamples({ now: '2026-11-27T03:00:00.000Z' });

test('サンプルは機材10点とデッキ3つ、最初の保管場所を使う', () => {
  assert.equal(samples.items.length, 10);
  assert.equal(samples.decks.length, 3);
  assert.deepEqual(samples.decks.map((deck) => deck.name), ['取材用', '旅行用大', '旅行用小']);
  const ids = new Set(samples.items.map((item) => item.id));
  assert.equal(ids.size, 10);
  for (const item of samples.items) {
    assert.ok(DEFAULT_FOLDERS.some((folder) => folder.id === item.folderId), item.folderId);
    assert.ok(item.price > 0);
  }
  assert.ok(samples.items.some((item) => item.favorite));
  assert.ok(samples.items.some((item) => item.need));
});

test('サンプルはJANを持たない（実在の商品と取り違えない）', () => {
  for (const item of samples.items) assert.equal(item.jan, '', item.name);
});

test('サンプルのデッキは実在する機材だけを指し、合計が計算できる', () => {
  for (const deck of samples.decks) {
    assert.ok(deck.entries.length >= 3);
    const summary = deckSummary(deck, samples.items);
    assert.equal(summary.missing, 0);
    assert.ok(summary.points >= 3);
    assert.ok(summary.value > 0);
    assert.equal(summary.checked, 0);
  }
});

test('サンプルの総額は取材用デッキより大きい', () => {
  const stock = stockSummary(samples.items);
  const interview = deckSummary(samples.decks[0], samples.items);
  assert.ok(stock.value > interview.value);
  assert.equal(stock.kinds, 10);
});
