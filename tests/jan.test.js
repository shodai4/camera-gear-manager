import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidJAN, normalizeJAN } from '../core.js';
import {
  CATALOG_PROVISIONAL, JAN_DICTIONARY, UNKNOWN_MAKER, catalogCount, catalogSubline, catalogToItem,
  catalogTree, lookupJAN, normalizeEntry, searchCatalog,
} from '../jan-database.js';

const ALLOWED_CATEGORIES = new Set(['ボディ', 'レンズ', '三脚', 'メディア', '照明', 'バッグ', 'フィルター', 'アクセサリ']);

test('内蔵カタログは3,000件以上あり、JANは13桁で妥当・重複なし', () => {
  assert.ok(JAN_DICTIONARY.length >= 3000, `${JAN_DICTIONARY.length}件`);
  assert.equal(catalogCount(), JAN_DICTIONARY.length);
  const seen = new Set();
  for (const entry of JAN_DICTIONARY) {
    assert.match(entry.jan, /^\d{13}$/, `${entry.name} のJAN`);
    assert.equal(isValidJAN(entry.jan), true, `${entry.name} のチェックディジット`);
    assert.equal(seen.has(entry.jan), false, `JANの重複: ${entry.jan}`);
    seen.add(entry.jan);
    assert.ok(entry.name);
    assert.ok(entry.maker);
    assert.ok(entry.series);
    assert.ok(ALLOWED_CATEGORIES.has(entry.category), `${entry.name}: ${entry.category}`);
  }
  assert.equal(CATALOG_PROVISIONAL, false);
});

test('メーカーが空のレコードは「その他」にまとめ、推測で埋めない', () => {
  const entry = normalizeEntry(['4901234567894', 'テスト商品', '', 'lens', 'F2.8', '', 'TEST-1', 'jancode', '', '', 0]);
  assert.equal(entry.maker, UNKNOWN_MAKER);
  assert.equal(entry.series, 'その他（レンズ）');
  assert.equal(entry.price, null);
  const many = JAN_DICTIONARY.filter((row) => row.maker === UNKNOWN_MAKER);
  assert.ok(many.length > 300, `${many.length}件`);
  const fallback = many.filter((row) => row.series.startsWith('その他（'));
  assert.ok(fallback.length >= 400, `${fallback.length}件`);
  for (const row of many) assert.ok(row.series);
});

test('配列（11要素）と object の両方を読める', () => {
  const fromArray = normalizeEntry(['4901234567894', 'レンズA', 'ソニー', 'lens', 'F1.8', '50mm', 'SEL50', 'official', 'α7', '50mm f1.8', 45000]);
  assert.deepEqual(
    { jan: fromArray.jan, maker: fromArray.maker, series: fromArray.series, name: fromArray.name, category: fromArray.category, model: fromArray.model, price: fromArray.price },
    { jan: '4901234567894', maker: 'ソニー', series: 'α7', name: 'レンズA', category: 'レンズ', model: 'SEL50', price: 45000 },
  );
  const fromObject = normalizeEntry({ jan: '4901234567894', name: 'レンズB', maker: 'キヤノン', category: 'レンズ', model: 'RF50', price: 0 });
  assert.equal(fromObject.category, 'レンズ');
  assert.equal(fromObject.price, null);
  assert.equal(normalizeEntry(['123', 'x', 'y', 'lens']), null);
  assert.equal(normalizeEntry(null), null);
});

test('空のシリーズは「その他（カテゴリ）」に分かれ、1つの巨大な塊にならない', () => {
  const tree = catalogTree();
  const kenko = tree.find((maker) => maker.name === 'ケンコー');
  assert.ok(kenko);
  assert.ok(kenko.series.some((series) => series.name === 'その他（アクセサリ）'));
  assert.ok(kenko.series.length >= 5);
  for (const series of kenko.series) assert.ok(series.count <= 1000, `${series.name} が大きすぎます`);
});

test('カタログはメーカー ＞ シリーズ（五十音順・件数つき）にまとまる', () => {
  const tree = catalogTree();
  assert.ok(tree.length >= 15);
  const names = tree.map((maker) => maker.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'ja')));
  assert.equal(tree.reduce((total, maker) => total + maker.count, 0), JAN_DICTIONARY.length);
  const sony = tree.find((maker) => maker.name === 'ソニー');
  assert.ok(sony && sony.count >= 20);
  assert.ok(sony.series.some((series) => series.name === 'α7'));
  for (const maker of tree) {
    assert.equal(maker.series.reduce((total, series) => total + series.count, 0), maker.count);
    for (const series of maker.series) assert.equal(series.count, series.items.length);
  }
});

test('JAN照合は完全一致だけ（部分一致では引かない）', () => {
  const entry = JAN_DICTIONARY[0];
  assert.equal(lookupJAN(entry.jan)?.name, entry.name);
  assert.equal(lookupJAN(` ${entry.jan} `)?.jan, entry.jan);
  assert.equal(lookupJAN(entry.jan.slice(0, 12)), null);
  assert.equal(lookupJAN(''), null);
  assert.equal(lookupJAN(normalizeJAN(entry.jan))?.jan, entry.jan);
});

test('カタログ検索はメーカー・型番・JAN・かなの揺れに対応', () => {
  const sony = JAN_DICTIONARY.find((entry) => entry.maker === 'ソニー' && entry.model);
  assert.ok(sony);
  const sonyHits = searchCatalog(JAN_DICTIONARY, 'そにー');
  assert.ok(sonyHits.length >= 20);
  assert.ok(sonyHits.some((entry) => entry.maker === 'ソニー'));
  const modelHit = searchCatalog(JAN_DICTIONARY, sony.model);
  assert.ok(modelHit.some((entry) => entry.jan === sony.jan));
  const jan = JAN_DICTIONARY[100].jan;
  assert.equal(searchCatalog(JAN_DICTIONARY, jan)[0].jan, jan);
  assert.equal(searchCatalog(JAN_DICTIONARY, '存在しない商品名XYZ').length, 0);
  assert.equal(searchCatalog(JAN_DICTIONARY, '', { limit: 5 }).length, 5);
  assert.ok(searchCatalog(JAN_DICTIONARY, 'フィルター').length > 0);
});

test('価格の無いカタログは price: null（0円と表示しない）', () => {
  for (const entry of JAN_DICTIONARY) assert.ok(entry.price === null || entry.price > 0);
  const entry = JAN_DICTIONARY.find((row) => row.name.includes('RF50mm')) || JAN_DICTIONARY[1];
  const item = catalogToItem(entry, { folderId: 'dry-cabinet' });
  assert.equal(item.price, entry.price);
  assert.equal(item.jan, entry.jan);
  assert.equal(item.qty, 1);
  assert.equal(item.folderId, 'dry-cabinet');
  assert.equal(item.name, entry.name);
});

test('メーカー不明のカタログから機材にすると、メーカーは空のまま', () => {
  const entry = JAN_DICTIONARY.find((row) => row.maker === UNKNOWN_MAKER);
  const item = catalogToItem(entry, { folderId: 'dry-cabinet' });
  assert.equal(item.maker, '');
  assert.equal(item.category, entry.category);
});

test('補足行は空の項目を詰めてつなぐ', () => {
  assert.equal(catalogSubline({ maker: 'ソニー', series: 'α7', model: 'ILCE-7M4' }), 'ソニー ・ α7 ・ ILCE-7M4');
  assert.equal(catalogSubline({ maker: 'ソニー', series: '', model: '' }), 'ソニー');
});
