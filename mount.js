// マウント（レンズの取り付け規格）の判定と、ボディ×レンズの相性。
// 商品名・シリーズ名から推定するが、確信が持てないときは空（未設定）を返す。
// 間違って「使える」と言わないことを優先する。
// DOM に触れないので node --test からそのまま呼べる。

/** 選べるマウント（この並びが選択肢の順。short はデッキのバッジ用の短い表示） */
export const MOUNTS = [
  { id: 'RF', label: 'RF', short: 'RF', family: 'RF' },
  { id: 'EF', label: 'EF', short: 'EF', family: 'EF' },
  { id: 'EF-S', label: 'EF-S', short: 'EF-S', family: 'EFS' },
  { id: 'EF-M', label: 'EF-M', short: 'EF-M', family: 'EFM' },
  { id: 'E', label: 'E（FE）', short: 'E', family: 'E' },
  { id: 'Z', label: 'Z', short: 'Z', family: 'Z' },
  { id: 'F', label: 'F', short: 'F', family: 'F' },
  { id: 'X', label: 'X', short: 'X', family: 'X' },
  { id: 'G', label: 'G（GFX）', short: 'G', family: 'G' },
  { id: 'MFT', label: 'マイクロフォーサーズ', short: 'MFT', family: 'MFT' },
  { id: 'L', label: 'L', short: 'L', family: 'L' },
  { id: 'K', label: 'K', short: 'K', family: 'K' },
  { id: 'OTHER', label: 'その他', short: '他', family: '' },
];

const MOUNT_IDS = MOUNTS.map((mount) => mount.id);

function text(value) {
  return String(value == null ? '' : value).trim();
}

/** 表示用の正規化（全角英数→半角・小文字・空白を1つに） */
function normalizeText(value) {
  return text(value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** マウントのID（'rf' や 'マイクロフォーサーズ' のような表記もIDに寄せる。不明は空） */
export function normalizeMount(value) {
  const raw = normalizeText(value);
  if (!raw) return '';
  const upper = raw.toUpperCase().replace(/\s+/g, '');
  const direct = MOUNTS.find((mount) => mount.id.toUpperCase() === upper);
  if (direct) return direct.id;
  if (/^(E|FE)(マウント)?$/.test(upper)) return 'E';
  if (/^EF-?M$/.test(upper)) return 'EF-M';
  if (/^EF-?S$/.test(upper)) return 'EF-S';
  const byLabel = MOUNTS.find((mount) => normalizeText(mount.label) === raw);
  if (byLabel) return byLabel.id;
  if (raw.includes('マイクロフォーサーズ') || raw === 'mft') return 'MFT';
  if (raw === 'その他' || raw === '他') return 'OTHER';
  return '';
}

/** バッジ用の短い表示（未設定は空） */
export function mountShort(value) {
  const id = normalizeMount(value);
  if (!id) return '';
  return MOUNTS.find((mount) => mount.id === id)?.short || id;
}

/** 選択肢用の表示名（未設定は空） */
export function mountLabel(value) {
  const id = normalizeMount(value);
  if (!id) return '';
  return MOUNTS.find((mount) => mount.id === id)?.label || id;
}

/** 同じマウント系統か（MFT と LUMIX G のような呼び分けを同じ扱いにする） */
export function mountFamily(value) {
  const id = normalizeMount(value);
  if (!id) return '';
  return MOUNTS.find((mount) => mount.id === id)?.family || '';
}

/*
 * 商品名・シリーズ名からの推定ルール（上から順に見て、最初に当たったものを採る）。
 * 「EF-M」は「EF」より先、「RF」は「F」より先に置く（短い名前が長い名前に食われないように）。
 */
const RULES = [
  { mount: 'EF-M', re: /ef-?m\b|\befm\d|eos\s?m\d/ },
  { mount: 'EF-S', re: /ef-?s\b|\befs\d/ },
  { mount: 'RF', re: /rf-?s?\d|rf\s?マウント|rfレンズ|eos\s?rp?\b|eos\s?r\d/ },
  { mount: 'EF', re: /\bef-?s?\d|ef\s?マウント|efレンズ|eos\s?\d+d\b|eos\s?kiss/ },
  { mount: 'Z', re: /nikon\s?z|nikkor\s?z|\bz\s?マウント|\bz\s?(?:5|6|7|8|9|30|50|fc)\b|\bz\d{1,2}\b|\bz\s?\d+-\d+\s?mm/ },
  { mount: 'F', re: /nikkor|\bf\s?マウント|\baf-[sp]\b|\bd\d{3,4}\b|\bnikon\s?f\b/ },
  {
    mount: 'E',
    re: /\be\s?マウント|\bfe\s?\d|\be\s?\d{1,3}(?:-\d{1,3})?\s?mm|\bsel\d|\bilce-|α\d{4}|\ba7\s?(?:2|3|4|r|c|s|m)?\b|\ba6\d{3}\b|\ba1\b|\ba9\b|\bzv-e|\bfx3\b|\bfx30\b/,
  },
  { mount: 'X', re: /\bx\s?マウント|\bxf\s?\d|\bxc\s?\d|\bx-t\d|\bx-h\d|\bx-s\d|\bx-e\d|\bx-pro\d?/ },
  { mount: 'G', re: /\bg\s?マウント|\bgfx|\bgf\d{2,3}\b/ },
  { mount: 'MFT', re: /マイクロフォーサーズ|\bmft\b|m\.?zuiko|lumix\s?g|\be-m\d|\be-p[l]?\d|\bom-\d|\bgh\d/ },
  { mount: 'L', re: /\bl\s?マウント|lumix\s?s\d|leica\s?sl|leica\s?tl|leica\s?cl|\bfp\b|\bsl2\b/ },
  { mount: 'K', re: /\bk\s?マウント|pentax\s?k|\bk-[135]\b|\bk-70\b|\bk-30\b|smc\s?pentax/ },
  { mount: 'OTHER', re: /\bq\s?マウント|\bother\s?マウント/ },
  // マウント名が無いときの手がかり（「キヤノン用」など）。曖昧なので最後に見る。
  { mount: 'EF', re: /キヤノン用/ },
  { mount: 'F', re: /ニコン用/ },
  { mount: 'E', re: /ソニー用/ },
  { mount: 'X', re: /フジフイルム用|富士フイルム用/ },
  { mount: 'MFT', re: /パナソニック用|オリンパス用/ },
];

/** 推定に使う文字列（機材・カタログ商品のどちらでも受ける） */
function haystackOf(source) {
  if (source && typeof source === 'object') {
    return normalizeText([
      source.name, source.maker, source.series, source.model,
      source.spec, source.size, source.keywords, source.category,
    ].filter(Boolean).join(' '));
  }
  return normalizeText(source);
}

/**
 * 商品名・シリーズ名などからマウントを推定する。決め手が無ければ空文字。
 * @param {object|string} source 機材・カタログ商品・自由な文字列
 */
export function inferMount(source) {
  const hay = haystackOf(source);
  if (!hay) return '';
  for (const rule of RULES) {
    if (rule.re.test(hay)) return rule.mount;
  }
  return '';
}

/** 機材のマウント（登録値 → 名前からの推定 → 空） */
export function itemMount(item) {
  if (!item) return '';
  return normalizeMount(item.mount) || inferMount(item);
}

/** ボディとレンズの相性。same=そのまま付く / other=マウント違い / unknown=判定できない */
export function mountMatch(bodyMount, lensMount) {
  const body = normalizeMount(bodyMount);
  const lens = normalizeMount(lensMount);
  if (!body || !lens) return 'unknown';
  if (body === lens) return 'same';
  return mountFamily(body) === mountFamily(lens) ? 'same' : 'other';
}

/**
 * デッキの機材から、ボディのマウントとレンズの相性をまとめる。
 * @param {Array<object>} items デッキに入っている機材（実データ）
 */
export function deckMountAdvice(items = []) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  const isBody = (item) => String(item.category) === 'ボディ' || String(item.category) === 'body';
  const isLens = (item) => String(item.category) === 'レンズ' || String(item.category) === 'lens';
  const bodies = list.filter((item) => isBody(item) && itemMount(item));
  const lenses = list.filter(isLens);
  const bodyMounts = [...new Set(bodies.map((item) => itemMount(item)))];
  const usable = [];
  const adapter = [];
  const unknown = [];
  for (const lens of lenses) {
    const mount = itemMount(lens);
    if (!mount || !bodyMounts.length) {
      unknown.push(lens);
    } else if (bodyMounts.some((bodyMount) => mountMatch(bodyMount, mount) === 'same')) {
      usable.push(lens);
    } else {
      adapter.push(lens);
    }
  }
  return {
    bodyMounts,
    lensCount: lenses.length,
    usable,
    adapter,
    unknown,
    mixed: bodyMounts.length > 1,
  };
}

/** 1行で出す相性のまとめ（文字は少なめ） */
export function mountAdviceText(advice) {
  if (!advice || !advice.lensCount) return '';
  if (!advice.bodyMounts.length) return 'ボディのマウント未設定';
  const label = advice.bodyMounts.map((mount) => mountShort(mount)).join('/');
  if (!advice.usable.length && !advice.adapter.length) return `${label}：レンズのマウント未設定`;
  const parts = [`${label}：${advice.usable.length}本OK`];
  if (advice.adapter.length) parts.push(`他${advice.adapter.length}本はアダプター`);
  if (advice.unknown.length) parts.push(`未設定${advice.unknown.length}本`);
  return parts.join(' ・ ');
}

/** レンズ1本の相性（バッジの色分け用） */
export function lensMountStatus(lens, advice) {
  const mount = itemMount(lens);
  if (!mount || !advice || !advice.bodyMounts.length) return { mount, status: 'unknown' };
  const ok = advice.bodyMounts.some((bodyMount) => mountMatch(bodyMount, mount) === 'same');
  return { mount, status: ok ? 'ok' : 'other' };
}

/** マウントIDの一覧（選択肢の組み立て用） */
export function mountOptions() {
  return MOUNTS.map((mount) => ({ id: mount.id, label: mount.label }));
}

/** 未設定も含めた選択肢（手動の追加・編集で使う） */
export function mountSelectOptions() {
  return [{ id: '', label: '未設定' }, ...mountOptions()];
}

/** マウントIDが一覧にあるか（保存前の確認用） */
export function isMountId(value) {
  return MOUNT_IDS.includes(text(value));
}
