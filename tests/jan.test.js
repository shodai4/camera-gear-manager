import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidJAN, normalizeJAN } from '../core.js';
import {
  CATALOG_PROVISIONAL, JAN_DICTIONARY, UNKNOWN_MAKER, catalogCount, catalogKey, catalogSubline,
  catalogToItem, catalogTree, countOwned, findCatalogEntry, lookupJAN, normalizeEntry, searchCatalog,
  warmSearchCache,
} from '../jan-database.js';

const ALLOWED_CATEGORIES = new Set(['ボディ', 'レンズ', '三脚', 'メディア', '照明', 'バッグ', 'フィルター', 'アクセサリ']);

test('内蔵カタログは3,000件以上あり、JANは13桁で妥当・JANありの重複なし', () => {
  assert.ok(JAN_DICTIONARY.length >= 3000, `${JAN_DICTIONARY.length}件`);
  assert.equal(catalogCount(), JAN_DICTIONARY.length);
  const seenJAN = new Set();
  const seenKey = new Set();
  for (const entry of JAN_DICTIONARY) {
    // JANが無い商品（型番・海外製品など）は jan が空。ある場合は13桁で妥当。
    if (entry.jan) {
      assert.match(entry.jan, /^\d{13}$/, `${entry.name} のJAN`);
      assert.equal(isValidJAN(entry.jan), true, `${entry.name} のチェックディジット`);
      assert.equal(seenJAN.has(entry.jan), false, `JANの重複: ${entry.jan}`);
      seenJAN.add(entry.jan);
    }
    const key = catalogKey(entry);
    assert.equal(seenKey.has(key), false, `商品の重複: ${key}`);
    seenKey.add(key);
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
  // JAN辞書（約16,000件）はメーカー欄が埋まっているので、空のメーカーは少数（実測58件）。
  // それでも「その他」に寄せること・中身が空にならないことを確かめる。
  assert.ok(many.length >= 50, `${many.length}件`);
  const fallback = many.filter((row) => row.series.startsWith('その他（'));
  assert.ok(fallback.length >= 50, `${fallback.length}件`);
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
  // ケンコーは2,453件の大口メーカー。シリーズ不明のアクセサリ（実測1,424件）が
  // 1つにまとまるのは実データの性質で、推測でシリーズを割らない方針を優先する。
  for (const series of kenko.series) assert.ok(series.count <= 1500, `${series.name} が大きすぎます`);
  // カタログ全体で見ても、1つのまとめ先が全体の1割を超えない（全部を1つの塊に寄せていない）
  const biggest = Math.max(...tree.flatMap((maker) => maker.series.map((series) => series.count)));
  assert.ok(biggest < JAN_DICTIONARY.length * 0.1, `最大のまとめ先が ${biggest} 件`);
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

test('JAN照合は完全一致だけ（部分一致では引かない・JANなしは引かない）', () => {
  const entry = JAN_DICTIONARY.find((row) => row.jan);
  assert.equal(lookupJAN(entry.jan)?.name, entry.name);
  assert.equal(lookupJAN(` ${entry.jan} `)?.jan, entry.jan);
  assert.equal(lookupJAN(entry.jan.slice(0, 12)), null);
  assert.equal(lookupJAN(''), null);
  assert.equal(lookupJAN(normalizeJAN(entry.jan))?.jan, entry.jan);
  assert.equal(lookupJAN('nojan:キヤノン:EOS R5 Mark II'), null);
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

test('検索用の正規化文字列（_hay）は1件1回だけ作って使い回す', () => {
  // ヒットしない語で全件を走査させ、その時点で全件ぶんの検索用文字列ができる
  assert.equal(searchCatalog(JAN_DICTIONARY, 'zzz存在しない語zzz').length, 0);
  assert.equal(JAN_DICTIONARY.filter((entry) => typeof entry._hay !== 'string').length, 0);
  const sample = JAN_DICTIONARY[0];
  const hay = sample._hay;
  assert.ok(hay.length > 0);
  // 2回目の検索では作り直さず、同じ文字列を使う
  searchCatalog(JAN_DICTIONARY, 'キヤノン');
  assert.equal(JAN_DICTIONARY[0]._hay, hay);
  // 中身は normalizeSearchText と同じ（カタカナ→ひらがな・小文字・全角→半角）
  const sony = JAN_DICTIONARY.find((entry) => entry.maker === 'ソニー');
  assert.ok(sony._hay.includes('そにー'), sony._hay.slice(0, 60));
  assert.equal(sony._hay, sony._hay.toLowerCase());
});

test('裏で検索用の文字列を作る warmSearchCache は少しずつ進む', async () => {
  const dict = [
    { name: 'テスト レンズ', maker: 'ソニー', series: 'α7', model: 'SEL50', spec: '', size: '', keywords: '', category: 'レンズ', jan: '' },
    { name: 'テスト ボディ', maker: 'キヤノン', series: 'EOS R', model: 'EOSR5', spec: '', size: '', keywords: '', category: 'ボディ', jan: '' },
    { name: 'テスト 三脚', maker: 'ベルボン', series: '', model: '', spec: '', size: '', keywords: '', category: '三脚', jan: '' },
  ];
  const ticks = [];
  const promise = warmSearchCache({ dict, chunkSize: 1, schedule: (fn) => ticks.push(fn) });
  // 1件ずつ区切って進む（同期的に一気に全部を処理しない）
  assert.ok(dict[0]._hay, '1件目はすぐ作る');
  assert.equal(dict[1]._hay, undefined);
  let guard = 0;
  while (ticks.length && guard < 10) {
    ticks.shift()();
    guard += 1;
  }
  assert.equal(await promise, 3);
  assert.ok(dict[1]._hay.includes('きやのん'), dict[1]._hay);
  assert.ok(dict[2]._hay.length > 0);
  // warmSearchCache を呼んでも検索結果は変わらない
  assert.ok(searchCatalog(dict, 'そにー').some((entry) => entry.name === 'テスト レンズ'));
  // 空の辞書でも止まらない
  assert.equal(await warmSearchCache({ dict: [], schedule: (fn) => fn() }), 0);
});

test('統合で JAN と価格の両方が生きている商品がある（同じ型番＋メーカーだけを統合）', () => {
  const both = JAN_DICTIONARY.filter((entry) => entry.jan && entry.price);
  assert.ok(both.length >= 20, `${both.length}件`);
  // 実例: 型番 DSC-RX100M7 はJAN側の型番と価格側の実売価格が1件に統合されている
  const rx100 = JAN_DICTIONARY.find((entry) => entry.jan === '4548736106284');
  assert.ok(rx100, 'DSC-RX100M7 のJAN側レコードがありません');
  assert.equal(rx100.model, 'DSC-RX100M7');
  assert.equal(rx100.price, 162000);
  // 統合してもJANの重複は無く、型番の揺れで二重に並ばない
  assert.equal(JAN_DICTIONARY.filter((entry) => entry.model === 'DSC-RX100M7' && entry.jan).length, 1);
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

test('JANが無い商品も、商品名があれば収録できる（JANは空のまま）', () => {
  const entry = normalizeEntry(['', 'EOS R5 Mark II ボディ', 'キヤノン', 'ボディ', 'RFマウント', '', '', 'kakaku', 'EOS R', 'eos r5', 517400]);
  assert.equal(entry.jan, '');
  assert.equal(entry.name, 'EOS R5 Mark II ボディ');
  assert.equal(entry.maker, 'キヤノン');
  assert.equal(entry.category, 'ボディ');
  assert.equal(entry.price, 517400);
  // null / undefined のJANも「JANなし」として扱う
  assert.equal(normalizeEntry({ jan: null, name: 'テストレンズ', maker: 'ソニー', category: 'レンズ' }).jan, '');
  // 商品名が無ければJANがあっても収録しない
  assert.equal(normalizeEntry(['4901234567894', '', 'キヤノン', 'lens']), null);
  // JANが入っているのに13桁でなければ捨てる（打ち間違いを混ぜない）
  assert.equal(normalizeEntry(['49012345678', 'テスト', 'キヤノン', 'lens']), null);
});

test('カタログのキーはJAN、無ければ nojan:メーカー:型番（無ければ商品名）', () => {
  assert.equal(catalogKey({ jan: '4901234567894', maker: 'ソニー', name: 'x' }), '4901234567894');
  assert.equal(catalogKey({ jan: '', maker: 'キヤノン', model: 'EOSR5', name: 'EOS R5' }), 'nojan:キヤノン:EOSR5');
  assert.equal(catalogKey({ jan: '', maker: 'キヤノン', name: 'EOS R5 ボディ' }), 'nojan:キヤノン:EOS R5 ボディ');
  assert.equal(catalogKey({ jan: '' }), 'nojan:その他:');
  assert.equal(catalogKey(null), '');
});

test('JANなしの商品も、キーから引けて・機材に追加できる', () => {
  const nojan = JAN_DICTIONARY.find((entry) => !entry.jan && entry.category === 'ボディ');
  assert.ok(nojan, 'JANなしのボディがカタログにありません');
  const key = catalogKey(nojan);
  assert.equal(findCatalogEntry(key)?.name, nojan.name);
  assert.equal(findCatalogEntry(` ${key} `)?.name, nojan.name);
  assert.equal(findCatalogEntry('nojan:存在しない:商品'), null);
  const item = catalogToItem(nojan, { folderId: 'dry-cabinet' });
  assert.equal(item.jan, '');
  assert.equal(item.name, nojan.name);
  assert.equal(item.price, nojan.price);
  // マウントは商品名から推定する（ボディ・レンズだけ）
  assert.ok(item.mount, `${nojan.name} のマウントが空です`);
  // JANがある商品はこれまで通りJANで引ける
  const withJan = JAN_DICTIONARY.find((entry) => entry.jan);
  assert.equal(findCatalogEntry(withJan.jan)?.jan, withJan.jan);
});

test('JANなしの商品も検索に出て、ツリーに並ぶ', () => {
  const hits = searchCatalog(JAN_DICTIONARY, 'EOS R5 Mark II');
  assert.ok(hits.length >= 1);
  assert.ok(hits.every((entry) => entry.category !== 'レンズ'));
  const nojanHits = hits.filter((entry) => !entry.jan);
  assert.ok(nojanHits.length >= 1, 'JANなしのヒットがありません');
  const tree = catalogTree();
  const canon = tree.find((maker) => maker.name === 'キヤノン');
  assert.ok(canon);
  const all = canon.series.flatMap((series) => series.items);
  assert.ok(all.some((entry) => !entry.jan), 'JANなしの商品がツリーにありません');
  assert.equal(tree.reduce((total, maker) => total + maker.count, 0), JAN_DICTIONARY.length);
});

test('パート2はJANを持たず、価格は実売価格か「なし」だけ（捏造した価格を入れない）', () => {
  const nojan = JAN_DICTIONARY.filter((entry) => !entry.jan);
  assert.ok(nojan.length >= 200, `${nojan.length}件`);
  for (const entry of nojan) {
    assert.equal(entry.jan, '');
    assert.ok(entry.price === null || (entry.price >= 200 && entry.price <= 2000000), `${entry.name}: ${entry.price}`);
  }
  // 価格が入っているものが一定数ある（全部0なら収集できていない）
  assert.ok(nojan.filter((entry) => entry.price).length >= 100);
  // 型番の重複が無い（同じ商品を二重に並べない）
  const keys = nojan.map((entry) => catalogKey(entry));
  assert.equal(new Set(keys).size, keys.length);
});

test('持っている数は、JANなしなら名前とメーカーで数える', () => {
  const nojan = JAN_DICTIONARY.find((entry) => !entry.jan);
  const items = [
    { name: nojan.name, maker: nojan.maker, jan: '' },
    { name: nojan.name, maker: nojan.maker, jan: '' },
    { name: '別の機材', maker: nojan.maker, jan: '' },
  ];
  assert.equal(countOwned(nojan, items), 2);
  const withJan = JAN_DICTIONARY.find((entry) => entry.jan);
  assert.equal(countOwned(withJan, [{ jan: withJan.jan }, { jan: withJan.jan }, { jan: '' }]), 2);
  assert.equal(countOwned(nojan, []), 0);
});

test('アクセサリにはマウントを付けない（名前の「EOS R5」を拾わない）', () => {
  const accessory = JAN_DICTIONARY.find((entry) => entry.category === 'アクセサリ' && /EOS R5|EOS R6|α7/.test(entry.name));
  assert.ok(accessory, 'アクセサリのサンプルが見つかりません');
  assert.equal(catalogToItem(accessory, {}).mount, '');
  const lens = JAN_DICTIONARY.find((entry) => entry.category === 'レンズ' && entry.maker === 'キヤノン' && entry.jan);
  assert.ok(catalogToItem(lens, {}).mount);
});

test('レンズのサイズ欄は絞り（F値）で、焦点距離を入れない', () => {
  const lenses = JAN_DICTIONARY.filter((entry) => !entry.jan && entry.category === 'レンズ');
  for (const entry of lenses) {
    if (!entry.size) continue;
    assert.match(entry.size, /^F[\d.]+(?:-[\d.]+)?$/, `${entry.name}: ${entry.size}`);
    assert.ok(!/mm/i.test(entry.size), `${entry.name}: ${entry.size}`);
  }
  const named = lenses.filter((entry) => /f\/?1\.8|F1\.8/.test(entry.name));
  assert.ok(named.length >= 3);
  assert.ok(named.every((entry) => entry.size.startsWith('F1.8')), named.map((e) => `${e.name}=${e.size}`).join(' / '));
});
