import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blankState, buildJAN, calcCheckDigit, categoryName, categoryTotals, classifyJAN, createItem,
  createStore, exportState, filterItems, formatMoney, formatYen, importState, isValidJAN, itemValue,
  mergeStates, needList, normalizeJAN, normalizeSearchText, normalizeState, stateToCSV, stockSummary,
  DEFAULT_FOLDERS, FAVORITE_FOLDER_ID,
} from '../core.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

test('createItem は足りない項目を補い、数量・価格を整える', () => {
  const item = createItem({ name: ' α7 IV ', price: '298000.7', qty: -3, category: 'ボディ', folderId: 'nope' });
  assert.equal(item.name, 'α7 IV');
  assert.equal(item.price, 298000);
  assert.equal(item.qty, 0);
  assert.equal(item.category, 'ボディ');
  assert.equal(item.folderId, 'nope'); // 保存時に normalizeState が実在する場所へ寄せる
  assert.equal(item.favorite, false);
  assert.equal(item.need, false);
  assert.ok(item.id);
  assert.ok(item.createdAt);
});

test('数量と価格の入力は範囲内に収める', () => {
  assert.equal(createItem({ name: 'a', qty: '12.9' }).qty, 12);
  assert.equal(createItem({ name: 'a', qty: 10000 }).qty, 999);
  assert.equal(createItem({ name: 'a', price: -5 }).price, 0);
  assert.equal(createItem({ name: 'a', price: '' }).price, null);
});

test('総額は 価格 × 数量 を全機材で足し、点数と種類を返す', () => {
  const items = [
    createItem({ name: 'ボディ', price: 300000, qty: 1 }),
    createItem({ name: 'レンズ', price: 100000, qty: 2 }),
    createItem({ name: 'SD', price: 10000, qty: 3 }),
    createItem({ name: '価格なし', price: null, qty: 1 }),
  ];
  assert.equal(itemValue(items[1]), 200000);
  const summary = stockSummary(items);
  assert.equal(summary.kinds, 4);
  assert.equal(summary.qty, 7);
  assert.equal(summary.value, 530000);
  assert.equal(summary.priced, 3);
});

test('カテゴリ別は金額の多い順にまとまる', () => {
  const items = [
    createItem({ name: 'a', category: 'レンズ', price: 50000, qty: 1 }),
    createItem({ name: 'b', category: 'ボディ', price: 300000, qty: 1 }),
    createItem({ name: 'c', category: 'レンズ', price: 20000, qty: 1 }),
  ];
  const rows = categoryTotals(items);
  assert.deepEqual(rows.map((row) => row.name), ['ボディ', 'レンズ']);
  assert.equal(rows[1].value, 70000);
  assert.equal(rows[1].kinds, 2);
});

test('金額の表示は3桁区切りとマスク', () => {
  assert.equal(formatYen(1248500), '¥1,248,500');
  assert.equal(formatYen(0), '¥0');
  assert.equal(formatMoney(684000), '¥684,000');
  assert.equal(formatMoney(684000, { masked: true }), '¥***,***');
});

test('JANは全角・空白・ハイフンを落として13桁で検証する', () => {
  assert.equal(normalizeJAN('４９０００００００００１６'), '4900000000016');
  assert.equal(normalizeJAN('490-0000 000016'), '4900000000016');
  const jan = buildJAN('490123456789');
  assert.equal(calcCheckDigit('490123456789'), Number(jan[12]));
  assert.equal(isValidJAN(jan), true);
  assert.equal(isValidJAN('4901234567890'), false);
  assert.equal(isValidJAN('123'), false);
});

test('検索はカタカナ・ひらがな・全角半角の揺れを吸収する', () => {
  assert.equal(normalizeSearchText('Ｇ　Ｍａｓｔｅｒ'), 'g master');
  assert.equal(normalizeSearchText('ホルベイン'), normalizeSearchText('ほるべいん'));
  const items = [
    createItem({ name: 'FE 24-70mm F2.8 GM II', maker: 'ソニー', model: 'SEL2470GM2', jan: '4900000000054', price: 320000 }),
    createItem({ name: 'X100VI', maker: '富士フイルム', price: 258000 }),
  ];
  assert.equal(filterItems(items, { q: 'そにー' }).length, 1);
  assert.equal(filterItems(items, { q: 'sel2470' }).length, 1);
  assert.equal(filterItems(items, { q: '900000000054' }).length, 1);
  assert.equal(filterItems(items, { q: 'キヤノン' }).length, 0);
});

test('保管場所・買うもの・お気に入りで絞れる', () => {
  const items = [
    createItem({ name: 'a', folderId: 'dry-cabinet', need: true }),
    createItem({ name: 'b', folderId: 'camera-bag', favorite: true }),
  ];
  assert.equal(filterItems(items, { folderId: 'dry-cabinet' }).length, 1);
  assert.equal(filterItems(items, { folderId: FAVORITE_FOLDER_ID }).length, 1);
  assert.equal(filterItems(items, { need: true }).length, 1);
  assert.equal(needList(items).length, 1);
});

test('normalizeState は壊れた値・存在しない保管場所を直す', () => {
  const state = normalizeState({
    items: [{ name: 'a', folderId: 'unknown' }, { name: '' }],
    folders: [{ id: 'x', name: '車' }, { id: 'x', name: '重複' }],
    settings: { theme: 'neon', sort: 'bad', maskAmounts: 'yes' },
    decks: [{ name: '取材用', entries: [{ itemId: 'none', qty: 1 }] }],
  });
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].folderId, 'x');
  assert.equal(state.folders.length, 1);
  assert.equal(state.settings.theme, 'auto');
  assert.equal(state.settings.sort, 'updated');
  assert.equal(state.settings.maskAmounts, false);
  assert.equal(state.decks[0].entries.length, 0);
});

test('バックアップの書き出し・読み込みで同じ内容が戻る', () => {
  const state = blankState();
  state.items.push(createItem({ id: 'i1', name: 'α7 IV', maker: 'ソニー', price: 298000, qty: 1, jan: '4900000000016' }));
  state.decks.push({ id: 'd1', name: '取材用', presetId: 'interview', entries: [{ itemId: 'i1', qty: 1 }], checked: [], memo: '', createdAt: 'x', updatedAt: 'x' });
  const text = exportState(state, { now: new Date('2026-11-27T00:00:00Z') });
  assert.match(text, /"appName": "カメリコ"/);
  const back = importState(text);
  assert.equal(back.items.length, 1);
  assert.equal(back.items[0].name, 'α7 IV');
  assert.equal(back.decks[0].entries[0].itemId, 'i1');
});

test('別アプリのJSONは読み込まない', () => {
  assert.throws(() => importState('{"items": []}'), /カメリコのバックアップではありません/);
  assert.throws(() => importState('not json'), /形式が読めません/);
});

test('まとめる復元は新しい updatedAt の機材を残す', () => {
  const a = blankState();
  a.items.push(createItem({ id: 'i1', name: '古い名前', updatedAt: '2026-11-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z' }));
  const b = blankState();
  b.items.push(createItem({ id: 'i1', name: '新しい名前', updatedAt: '2026-11-20T00:00:00Z', createdAt: '2026-11-01T00:00:00Z' }));
  b.items.push(createItem({ id: 'i2', name: '追加分' }));
  const merged = mergeStates(a, b);
  assert.equal(merged.items.length, 2);
  assert.equal(merged.items.find((item) => item.id === 'i1').name, '新しい名前');
});

test('CSVはBOM付きで、ヘッダーと金額を含む', () => {
  const items = [createItem({ name: 'α7 IV', maker: 'ソニー', category: 'ボディ', price: 298000, qty: 2, folderId: 'dry-cabinet' })];
  const csv = stateToCSV(items);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.match(csv, /メーカー,商品名,カテゴリ/);
  assert.match(csv, /ソニー,α7 IV,ボディ/);
  assert.match(csv, /596000/);
});

test('保存は localStorage に残り、読み直せる', async () => {
  const storage = memoryStorage();
  const store = createStore({ storage, idb: null });
  let state = await store.load();
  assert.deepEqual(state.folders.map((folder) => folder.name), DEFAULT_FOLDERS.map((folder) => folder.name));
  state.items.push(createItem({ name: 'レンズ', price: 100000 }));
  store.save(state);
  const again = await store.load();
  assert.equal(again.items[0].name, 'レンズ');
  assert.equal(again.items[0].price, 100000);
});

test('保存が壊れていたら空の状態で始まる', async () => {
  const storage = memoryStorage();
  storage.setItem('camera-gear-manager/v1', '{broken');
  const store = createStore({ storage, idb: null });
  const state = await store.load();
  assert.equal(state.items.length, 0);
});

test('JAN照合は登録済み・カタログ・不明・不正を区別し、完全一致だけを見る', () => {
  const dict = [{ jan: '4900000000016', name: 'α7 IV ボディ', price: 298000 }];
  const items = [createItem({ name: 'α7 IV', jan: '4900000000016' })];
  assert.equal(classifyJAN('4900000000016', { items, dict }).kind, 'registered');
  assert.equal(classifyJAN('4900000000016', { items: [], dict }).kind, 'catalog');
  assert.equal(classifyJAN('4900000000023', { items, dict }).kind, 'unknown');
  assert.equal(classifyJAN('4900000000017', { items, dict }).kind, 'invalid'); // チェックディジット違い
  assert.equal(classifyJAN('abc', { items, dict }).kind, 'invalid');
});

test('カテゴリ名は id でも名前でも通る', () => {
  assert.equal(categoryName('body'), 'ボディ');
  assert.equal(categoryName('レンズ'), 'レンズ');
  assert.equal(categoryName('謎'), 'アクセサリ');
});
