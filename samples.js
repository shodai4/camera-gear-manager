// はじめて触るとき用のサンプル（設定の「サンプルを入れる」で入れる）。
// 画面の見え方と合計金額・デッキの動きを確かめるためのデモです。
// 価格はデモ用の例で、実売価格ではありません。JANは付けません（実在の商品と取り違えないため）。
// あとから自由に消せます。
import { createItem, DEFAULT_FOLDERS } from './core.js';
import { createDeck } from './deck.js';

const FOLDER = Object.fromEntries(DEFAULT_FOLDERS.map((folder) => [folder.id, folder.id]));

/**
 * サンプルの機材とデッキを作る（IDは呼ぶたびに新しい）。
 * 同じ機材を二重に入れないよう、呼び出し側で items が空のときだけ使う。
 */
export function buildSamples({ now = new Date().toISOString() } = {}) {
  const rows = [
    ['ソニー', 'α7 IV ボディ', 'ILCE-7M4', 'ボディ', 298000, 1, 'dry-cabinet', true, false],
    ['ソニー', 'FE 24-70mm F2.8 GM II', 'SEL2470GM2', 'レンズ', 320000, 1, 'dry-cabinet', true, false],
    ['ソニー', 'FE 70-200mm F2.8 GM OSS II', 'SEL70200GM2', 'レンズ', 380000, 1, 'dry-cabinet', false, false],
    ['ソニー', 'NP-FZ100 バッテリー', 'NP-FZ100', 'アクセサリ', 12000, 2, 'camera-bag', false, false],
    ['富士フイルム', 'X100VI', 'X100VI', 'ボディ', 258000, 1, 'home', true, false],
    ['マンフロット', 'Befree GT XPRO 三脚', 'MKBFRTC4GT-BH', '三脚', 58000, 1, 'camera-bag', false, false],
    ['サンディスク', 'Extreme PRO SDXC 128GB', 'SDSDXXD-128G', 'メディア', 9800, 3, 'camera-bag', false, true],
    ['ゴドックス', 'AD200Pro II ストロボ', 'AD200Pro II', '照明', 68000, 1, 'studio', false, false],
    ['ピークデザイン', 'Everyday Backpack 20L', 'BEDB-20-BK-3', 'バッグ', 38000, 1, 'home', false, false],
    ['ホヤ', 'PRO ND8 フィルター 77mm', 'PRO ND8 77mm', 'フィルター', 8000, 1, 'camera-bag', false, false],
  ];
  const items = rows.map(([maker, name, model, category, price, qty, folderId, favorite, need]) => createItem({
    maker, name, model, category, price, qty, folderId, favorite, need,
    memo: name.includes('バッテリー') ? '予備2本。撮影前に充電' : '',
  }, { now }));
  const byModel = new Map(items.map((item) => [item.model, item]));

  const make = (name, presetId, models) => createDeck({
    name,
    presetId,
    entries: models.map(([model, qty]) => ({ itemId: byModel.get(model)?.id, qty })).filter((entry) => entry.itemId),
  }, { now });

  const decks = [
    make('取材用', 'interview', [['ILCE-7M4', 1], ['SEL2470GM2', 1], ['SEL70200GM2', 1], ['NP-FZ100', 2], ['SDSDXXD-128G', 2], ['AD200Pro II', 1], ['MKBFRTC4GT-BH', 1]]),
    make('旅行用大', 'travel-large', [['ILCE-7M4', 1], ['SEL2470GM2', 1], ['SEL70200GM2', 1], ['MKBFRTC4GT-BH', 1], ['BEDB-20-BK-3', 1], ['SDSDXXD-128G', 2]]),
    make('旅行用小', 'travel-small', [['X100VI', 1], ['SDSDXXD-128G', 1], ['PRO ND8 77mm', 1]]),
  ];

  return { items, decks, folders: DEFAULT_FOLDERS.map((folder) => ({ ...folder })) };
}
