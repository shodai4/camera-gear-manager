import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MOUNTS, deckMountAdvice, inferMount, itemMount, lensMountStatus, mountAdviceText, mountLabel,
  mountMatch, mountSelectOptions, mountShort, normalizeMount,
} from '../mount.js';
import { createItem } from '../core.js';
import { createDeck, deckSummary, duplicateDeck } from '../deck.js';

const body = (name, mount, category = 'ボディ') => ({ id: name, name, category, mount });
const lens = (name, mount) => ({ id: name, name, category: 'レンズ', mount });

test('選べるマウントに指定の顔ぶれがそろっている', () => {
  const ids = MOUNTS.map((mount) => mount.id);
  for (const id of ['RF', 'EF', 'EF-M', 'E', 'Z', 'F', 'X', 'G', 'MFT', 'L', 'K', 'OTHER']) {
    assert.ok(ids.includes(id), `${id} がありません`);
  }
  // 表示は短く（バッジは4文字まで。EF-M / EF-S が最長）
  for (const mount of MOUNTS) assert.ok(mount.short.length <= 4, `${mount.id} の短縮表示が長い`);
});

test('表記のゆれをマウントIDに寄せる', () => {
  assert.equal(normalizeMount('rf'), 'RF');
  assert.equal(normalizeMount('EF-M'), 'EF-M');
  assert.equal(normalizeMount('EFM'), 'EF-M');
  assert.equal(normalizeMount('FE'), 'E');
  assert.equal(normalizeMount('マイクロフォーサーズ'), 'MFT');
  assert.equal(normalizeMount('マイクロフォーサーズ（MFT）'), 'MFT');
  assert.equal(normalizeMount('その他'), 'OTHER');
  assert.equal(normalizeMount(''), '');
  assert.equal(normalizeMount('なにか'), '');
  assert.equal(mountLabel('E'), 'E（FE）');
  assert.equal(mountShort('MFT'), 'MFT');
  assert.equal(mountShort(''), '');
});

test('商品名・シリーズ名からマウントを推定する（キヤノン）', () => {
  assert.equal(inferMount({ name: 'キヤノン RF24-105mm F4 L IS USM' }), 'RF');
  assert.equal(inferMount({ name: 'CANON EOS R6 ボディ' }), 'RF');
  assert.equal(inferMount({ name: 'EOS RP ボディ' }), 'RF');
  assert.equal(inferMount({ name: 'キヤノン EF70-200mm F2.8L' }), 'EF');
  assert.equal(inferMount({ name: 'EOS 5D Mark IV' }), 'EF');
  assert.equal(inferMount({ name: 'キヤノン EF-M 22mm F2 STM' }), 'EF-M');
  assert.equal(inferMount({ name: 'EF-S 18-55mm F3.5-5.6' }), 'EF-S');
  assert.equal(inferMount({ name: 'EOS Kiss X10' }), 'EF');
});

test('商品名・シリーズ名からマウントを推定する（ニコン・ソニー・富士・パナ）', () => {
  assert.equal(inferMount({ name: 'NIKKOR Z 24-70mm F4 S' }), 'Z');
  assert.equal(inferMount({ name: 'Nikon Z6II ボディ' }), 'Z');
  assert.equal(inferMount({ name: 'AF-S NIKKOR 50mm F1.8G' }), 'F');
  assert.equal(inferMount({ name: 'Nikon デジタル一眼レフカメラ D850' }), 'F');
  assert.equal(inferMount({ name: 'SONY 単焦点レンズ E 20mm F2.8 Eマウント用 APS-C専用 SEL20F28' }), 'E');
  assert.equal(inferMount({ name: 'α7 IV ボディ ILCE-7M4' }), 'E');
  assert.equal(inferMount({ name: 'FUJIFILM X-T5 ボディ' }), 'X');
  assert.equal(inferMount({ name: 'フジノン XF35mm F1.4 R' }), 'X');
  assert.equal(inferMount({ name: 'FUJIFILM GFX100S ボディ' }), 'G');
  assert.equal(inferMount({ name: 'パナソニック 単焦点レンズ マイクロフォーサーズ用 ライカ DG SUMMILUX 25mm/F1.4 H-X025' }), 'MFT');
  assert.equal(inferMount({ name: 'LUMIX G 20mm F1.7 ASPH.' }), 'MFT');
  assert.equal(inferMount({ name: 'OLYMPUS OM-D E-M10 MarkII' }), 'MFT');
  assert.equal(inferMount({ name: 'PENTAX K-3 Mark III' }), 'K');
  assert.equal(inferMount({ name: 'LUMIX S5II ボディ' }), 'L');
});

test('他社製レンズは「◯◯用」から推定する', () => {
  assert.equal(inferMount({ name: 'Tokina AT-X 116 PRO DX II 11-16mm キヤノン用 APS-C' }), 'EF');
  assert.equal(inferMount({ name: 'SIGMA 17-70mm ニコン用' }), 'F');
  assert.equal(inferMount({ name: 'タムロン 28-75mm ソニー用' }), 'E');
  assert.equal(inferMount({ name: 'レンズ フジフイルム用' }), 'X');
});

test('決め手が無ければ空（間違って「使える」と言わない）', () => {
  assert.equal(inferMount({ name: 'SLIK 三脚 PRO 700DX' }), '');
  assert.equal(inferMount({ name: 'KIOXIA EXCERIA SDXCカード 512GB' }), '');
  assert.equal(inferMount({}), '');
  assert.equal(inferMount(''), '');
  // レンズ付きフィルムの「レンズ」という語では推定しない
  assert.equal(inferMount({ name: 'ILFORD PHOTO レンズ付きフィルム SUCFLXP2S27' }), '');
});

test('機材は登録値が優先で、空なら名前から推定する', () => {
  assert.equal(itemMount({ name: 'なにか', mount: 'RF' }), 'RF');
  assert.equal(itemMount({ name: 'NIKKOR Z 24-70mm' }), 'Z');
  assert.equal(itemMount({ name: '三脚', category: '三脚' }), '');
  assert.equal(itemMount(null), '');
});

test('新規機材はボディ・レンズのときだけマウントを持つ', () => {
  const lensItem = createItem({ name: 'RF24-105mm F4 L IS USM', category: 'レンズ' });
  assert.equal(lensItem.mount, 'RF');
  const bodyItem = createItem({ name: 'EOS R6', category: 'ボディ' });
  assert.equal(bodyItem.mount, 'RF');
  const filter = createItem({ name: 'ZETA 77mm', category: 'フィルター' });
  assert.equal(filter.mount, '');
  // 手で選んだ値を上書きしない
  const manual = createItem({ name: 'NIKKOR Z 24-70mm', category: 'レンズ', mount: 'F' });
  assert.equal(manual.mount, 'F');
});

test('ボディとレンズの相性（同じ・違う・判定不能）', () => {
  assert.equal(mountMatch('RF', 'RF'), 'same');
  assert.equal(mountMatch('rf', 'RF'), 'same');
  assert.equal(mountMatch('RF', 'EF'), 'other');
  assert.equal(mountMatch('EF', 'EF-S'), 'other');
  assert.equal(mountMatch('MFT', 'MFT'), 'same');
  assert.equal(mountMatch('RF', ''), 'unknown');
  assert.equal(mountMatch('', 'EF'), 'unknown');
});

test('デッキのボディとレンズを照合して、使える／アダプター要を分ける', () => {
  const advice = deckMountAdvice([
    body('EOS R6', 'RF'),
    lens('RF24-105', 'RF'),
    lens('RF50', 'RF'),
    lens('EF70-200', 'EF'),
    lens('マウント不明レンズ', ''),
  ]);
  assert.deepEqual(advice.bodyMounts, ['RF']);
  assert.equal(advice.lensCount, 4);
  assert.equal(advice.usable.length, 2);
  assert.equal(advice.adapter.length, 1);
  assert.equal(advice.unknown.length, 1);
  assert.equal(advice.adapter[0].name, 'EF70-200');
  assert.equal(mountAdviceText(advice), 'RF：2本OK ・ 他1本はアダプター ・ 未設定1本');
});

test('ボディが無い・マウント未設定なら判定しない（誤った警告を出さない）', () => {
  const noBody = deckMountAdvice([lens('RF24-105', 'RF')]);
  assert.equal(noBody.bodyMounts.length, 0);
  assert.equal(noBody.unknown.length, 1);
  assert.equal(mountAdviceText(noBody), 'ボディのマウント未設定');

  const unknownBody = deckMountAdvice([body('謎ボディ', ''), lens('RF24-105', 'RF')]);
  assert.equal(unknownBody.unknown.length, 1);
  assert.equal(unknownBody.adapter.length, 0);

  const noLens = deckMountAdvice([body('EOS R6', 'RF')]);
  assert.equal(mountAdviceText(noLens), '');
});

test('レンズ1本のバッジは そのまま／アダプター／未判定 の3つ', () => {
  const advice = deckMountAdvice([body('EOS R6', 'RF'), lens('EF70-200', 'EF')]);
  assert.deepEqual(lensMountStatus(lens('RF50', 'RF'), advice), { mount: 'RF', status: 'ok' });
  assert.deepEqual(lensMountStatus(lens('EF70-200', 'EF'), advice), { mount: 'EF', status: 'other' });
  assert.deepEqual(lensMountStatus(lens('謎', ''), advice), { mount: '', status: 'unknown' });
  // ボディが無いときは判定しない
  assert.equal(lensMountStatus(lens('RF50', 'RF'), deckMountAdvice([lens('RF50', 'RF')])).status, 'unknown');
});

test('複数ボディのときは、どれかに合えば「使える」', () => {
  const advice = deckMountAdvice([
    body('EOS R6', 'RF'), body('EOS 5D', 'EF'),
    lens('RF24-105', 'RF'), lens('EF70-200', 'EF'), lens('NIKKOR Z 24-70', 'Z'),
  ]);
  assert.deepEqual([...advice.bodyMounts].sort(), ['EF', 'RF']);
  assert.equal(advice.usable.length, 2);
  assert.equal(advice.adapter.length, 1);
  assert.equal(mountAdviceText(advice), 'RF/EF：2本OK ・ 他1本はアダプター');
});

test('選択肢は「未設定」＋一覧（手動の追加・編集で使う）', () => {
  const options = mountSelectOptions();
  assert.equal(options[0].id, '');
  assert.equal(options[0].label, '未設定');
  assert.equal(options.length, MOUNTS.length + 1);
});

test('デッキの構成メモは保存・複製・読み直しで残る', () => {
  const deck = createDeck({ name: '取材用' });
  assert.equal(deck.memo, '');
  const withMemo = { ...deck, memo: 'R6 + RF24-105、予備バッテリー2本' };
  assert.equal(withMemo.memo, 'R6 + RF24-105、予備バッテリー2本');
  const copy = duplicateDeck(withMemo);
  assert.equal(copy.memo, 'R6 + RF24-105、予備バッテリー2本');
  assert.equal(createDeck({ name: 'x', memo: '  EOS R6  ' }).memo, 'EOS R6');
  // メモは合計金額や点数に影響しない
  const items = [createItem({ id: 'a', name: 'ボディ', category: 'ボディ', price: 100000 })];
  const withEntry = { ...withMemo, entries: [{ itemId: 'a', qty: 1 }], checked: [] };
  assert.equal(deckSummary(withEntry, items).value, 100000);
});

test('RF-S（キヤノンのAPS-C用RF）をRFと分けて扱い、ボディ側とは噛み合わせる', () => {
  assert.equal(normalizeMount('RF-S'), 'RF-S');
  assert.equal(normalizeMount('RFS'), 'RF-S');
  assert.equal(mountShort('RF-S'), 'RF-S');
  assert.equal(inferMount({ name: 'キヤノン RF-S18-45mm F4.5-6.3 IS STM' }), 'RF-S');
  assert.equal(inferMount({ name: 'RF-S 55-210mm F5-6.3 IS STM' }), 'RF-S');
  assert.equal(inferMount({ name: 'RF50mm F1.8 STM' }), 'RF');
  assert.equal(mountMatch('RF', 'RF-S'), 'same');
  assert.equal(mountMatch('RF-S', 'RF'), 'same');
  assert.equal(mountMatch('RF-S', 'EF'), 'other');
});

test('EF-SボディにはEFレンズも付く（EFボディにEF-Sレンズは付かない）', () => {
  assert.equal(mountMatch('EF-S', 'EF'), 'same');
  assert.equal(mountMatch('EF-S', 'EF-S'), 'same');
  assert.equal(mountMatch('EF', 'EF-S'), 'other');
  assert.equal(mountMatch('EF-M', 'EF'), 'other');
});

test('サードパーティの「◯◯用」表記からマウントを推定する', () => {
  assert.equal(inferMount({ name: '18-300mm F/3.5-6.3 Di III-A VC VXD (Model B061) [キヤノンRF用]' }), 'RF');
  assert.equal(inferMount({ name: '20-200mm F3.5-6.3 DG [ソニーE用]' }), 'E');
  assert.equal(inferMount({ name: '50-400mm F/4.5-6.3 Di III VC VXD (Model A067) [ニコンZ用]' }), 'Z');
  assert.equal(inferMount({ name: '50-120mm F2.8 DC OS [フジフイルム用]' }), 'X');
  assert.equal(inferMount({ name: '28-70mm F2.8 DG DN [ライカL用]' }), 'L');
  assert.equal(inferMount({ name: '25mm F1.7 [マイクロフォーサーズ用]' }), 'MFT');
  assert.equal(inferMount({ name: '50mm F1.8 [キヤノンEF用]' }), 'EF');
  // 「iPhone用」のような紛れはマウントと読まない
  assert.equal(inferMount({ name: 'iPhone用 カメラケース' }), '');
  assert.equal(inferMount({ name: 'タブレット用 スタンド' }), '');
});

test('主要ボディ・レンズはマウントが埋まる（デッキ照合が効く）', async () => {
  const { JAN_DICTIONARY } = await import('../jan-database.js');
  const COMPACT = /PowerShot|IXY|RICOH GR|(?<!GF)X100|COOLPIX|DSC-|VLOGCAM ZV-1|TG-|Tough|LUMIX DC-(?:TZ|TX|FZ|L10|SZ)|X-HF1|コンパクト|LEICA Q\d|\bQ3\b|D-LUX/;
  const nojanBodies = JAN_DICTIONARY.filter((entry) => !entry.jan && entry.category === 'ボディ');
  const nojanLenses = JAN_DICTIONARY.filter((entry) => !entry.jan && entry.category === 'レンズ');
  assert.ok(nojanBodies.length >= 40, `${nojanBodies.length}件`);
  assert.ok(nojanLenses.length >= 40, `${nojanLenses.length}件`);
  for (const entry of nojanBodies) {
    if (COMPACT.test(entry.name)) {
      assert.equal(inferMount(entry), '', `${entry.name} は固定レンズなのでマウントなし`);
      continue;
    }
    assert.ok(inferMount(entry), `${entry.name} のマウントが未判定です`);
  }
  // レンズは「◯◯用」が書かれていないサードパーティ品だけ未判定でよい
  const unknownLenses = nojanLenses.filter((entry) => !inferMount(entry));
  assert.ok(unknownLenses.length <= 6, `未判定のレンズが多い: ${unknownLenses.map((e) => e.name).join(' / ')}`);
  // 富士フイルム・キヤノン・ニコン・ソニーのレンズは必ず埋まっている
  for (const entry of nojanLenses) {
    if (['キヤノン', 'ニコン', 'ソニー', '富士フイルム'].includes(entry.maker)) {
      assert.ok(inferMount(entry), `${entry.maker} ${entry.name} のマウントが未判定です`);
    }
  }
});
