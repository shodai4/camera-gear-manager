import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AMAZON_HOST, SHOP_AFFILIATE_CONFIG, SHOPS,
  applyAffiliate, buildSearchQuery, describeSearchQuery, plainSearchUrl, productMetaRows, shopSearchLinks,
} from '../shops.js';

const card = {
  jan: '4902522301705',
  name: 'KIOXIA EXCERIA SDXCカード 512GB KLNEA512G',
  maker: 'キオクシア',
  series: 'EXCERIA',
  model: 'KLNEA512G',
  spec: 'UHS-I',
  size: '512GB',
  category: 'SDカード',
  price: 9800,
};

test('検索語はJANを最優先（数字の全角・ハイフンはJANに整える）', () => {
  assert.equal(buildSearchQuery(card), '4902522301705');
  assert.equal(buildSearchQuery({ ...card, jan: '４９０２５２２-３０１７０５' }), '4902522301705');
});

test('JANが無ければメーカー＋商品名＋型番（重なる語は繰り返さない）', () => {
  assert.equal(buildSearchQuery({ ...card, jan: '' }), 'キオクシア KIOXIA EXCERIA SDXCカード 512GB KLNEA512G');
  // 商品名にメーカー・型番が入っていれば足さない
  assert.equal(
    buildSearchQuery({ name: 'キオクシア EXCERIA 512GB', maker: 'キオクシア', model: 'EXCERIA' }),
    'キオクシア EXCERIA 512GB',
  );
  assert.equal(buildSearchQuery({}), '');
  assert.equal(buildSearchQuery({ jan: '123' }), ''); // 短すぎる数字はJANとして使わない
});

test('ショップごとの検索URL（Amazon・楽天市場・Yahoo!）', () => {
  assert.equal(plainSearchUrl('amazon', '4902522301705'), `https://${AMAZON_HOST}/s?k=4902522301705`);
  assert.equal(plainSearchUrl('rakuten', 'あ い'), 'https://search.rakuten.co.jp/search/mall/%E3%81%82%20%E3%81%84/');
  assert.equal(plainSearchUrl('yahoo', 'abc'), 'https://shopping.yahoo.co.jp/search?p=abc');
  assert.equal(plainSearchUrl('amazon', ''), '');
  assert.equal(plainSearchUrl('unknown', 'abc'), '');
});

test('アフィリエイト未設定なら素の検索URLのまま（カメリコの初期状態）', () => {
  assert.deepEqual(SHOP_AFFILIATE_CONFIG, { amazonTag: '', rakutenAffiliateId: '', yahooSid: '', yahooPid: '' });
  const links = shopSearchLinks(card);
  assert.equal(links.length, 3);
  assert.deepEqual(links.map((l) => l.id), ['amazon', 'rakuten', 'yahoo']);
  assert.equal(links[0].url, `https://${AMAZON_HOST}/s?k=4902522301705`);
  assert.ok(links.every((l) => !l.url.includes('tag=') && !l.url.includes('afl.rakuten') && !l.url.includes('valuecommerce')));
});

test('設定を入れると3ショップすべてに成果タグが付く', () => {
  const config = {
    amazonTag: 'shodai4-22',
    rakutenAffiliateId: 'abc.def',
    yahooSid: '1111',
    yahooPid: '2222',
  };
  const links = shopSearchLinks(card, config);
  assert.match(links[0].url, /\?k=4902522301705&tag=shodai4-22$/);
  assert.match(links[1].url, /^https:\/\/hb\.afl\.rakuten\.co\.jp\/hgc\/abc\.def\/\?pc=/);
  assert.match(links[1].url, /link_type=hybrid_url$/);
  assert.match(links[2].url, /^https:\/\/ck\.jp\.ap\.valuecommerce\.com\/servlet\/referral\?sid=1111&pid=2222&vc_url=/);
  // 元の検索URLはエンコードして入っている
  assert.ok(decodeURIComponent(links[2].url).includes('https://shopping.yahoo.co.jp/search?p=4902522301705'));
});

test('検索語が作れない商品はリンク無し（空のhrefを作らない）', () => {
  assert.deepEqual(shopSearchLinks({}), []);
  assert.deepEqual(shopSearchLinks({ jan: '123', name: '  ' }), []);
});

test('詳細シートの基本情報は空欄を出さず、JANと参考価格を拾う', () => {
  const rows = productMetaRows(card);
  const labels = rows.map((row) => row.label);
  assert.deepEqual(labels, ['メーカー', 'シリーズ', '型番', '規格', 'サイズ', 'カテゴリ', 'JAN']);
  assert.equal(rows.find((row) => row.label === 'JAN').value, '4902522301705');
  // 価格は画面側でマスク設定を通すため、ここでは返さない
  assert.ok(!labels.includes('参考価格'));
  const sparse = productMetaRows({ jan: '4902522301705', name: 'カード', maker: '', series: '', spec: '', size: '', category: '', model: '' });
  assert.deepEqual(sparse.map((row) => row.label), ['JAN']);
});

test('検索の説明はJAN検索か商品名検索かが分かる', () => {
  assert.equal(describeSearchQuery(card), 'JAN 4902522301705 で検索');
  assert.equal(describeSearchQuery({ ...card, jan: '' }), '「キオクシア KIOXIA EXCERIA SDXCカード 512GB KLNEA512G」で検索');
  assert.equal(describeSearchQuery({}), '');
});

test('ショップの並びは3つ（画面の3列ボタンと一致）', () => {
  assert.deepEqual(SHOPS.map((shop) => shop.label), ['Amazon', '楽天市場', 'Yahoo!']);
});
