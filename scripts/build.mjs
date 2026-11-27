// Capacitor iOS の土台: www/ を作る（公開ファイルと同一のものをそのままコピー）
// 使い方: npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WWW_DIR = path.join(ROOT, 'www');

/** Web版として公開しているファイル（capacitor.config.json の webDir に入れるもの） */
export const WEB_ASSETS = [
  'index.html',
  'privacy.html',
  'terms.html',
  'support.html',
  'styles.css',
  'core.js',
  'deck.js',
  'app.js',
  'shops.js',
  'mount.js',
  'icloud.js',
  'images.js',
  'scanner.js',
  'admob.js',
  'export-file.js',
  'samples.js',
  'jan-database.js',
  'manifest.webmanifest',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'vendor/html5-qrcode.min.js',
];

/**
 * ASSETS を www/ へコピーする。
 * data/jan-part-*.js は数が増えるので、ディレクトリを読んで全部コピーする。
 * @returns {{copied:string[], missing:string[]}}
 */
export function buildWebDir({ root = ROOT, outDir = WWW_DIR, assets = WEB_ASSETS } = {}) {
  const copied = [];
  const missing = [];
  fs.mkdirSync(outDir, { recursive: true });
  const dataDir = path.join(root, 'data');
  const dataAssets = fs.existsSync(dataDir)
    ? fs.readdirSync(dataDir).filter((f) => f.endsWith('.js')).map((f) => `data/${f}`)
    : [];
  for (const rel of [...assets, ...dataAssets]) {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) {
      missing.push(rel);
      continue;
    }
    const dest = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    copied.push(rel);
  }
  // 以前の実行で残った data/*.js を消す。
  // パートを統合・改名したとき（jan-part-1.js → 1a〜1d など）に、
  // 古いファイルが www/ に残ってアプリに同梱されるのを防ぐ。
  const outDataDir = path.join(outDir, 'data');
  const keep = new Set(dataAssets.map((rel) => path.basename(rel)));
  if (fs.existsSync(outDataDir)) {
    for (const file of fs.readdirSync(outDataDir)) {
      if (file.endsWith('.js') && !keep.has(file)) fs.rmSync(path.join(outDataDir, file), { force: true });
    }
  }
  return { copied, missing };
}

/**
 * 壊れた iOS プロジェクトの掃除。
 * ios/ が「あるが中身が足りない」（Podfile や xcodeproj が無い）状態で残っていると、
 * cap add が飛ばされて sync が ENOENT で落ちる。iOS プロジェクトは生成物（gitignore 済み）なので、
 * その形のときだけ丸ごと消して、次の cap add で作り直させる。
 */
export function cleanBrokenIos({ root = ROOT } = {}) {
  const iosDir = path.join(root, 'ios');
  if (!fs.existsSync(iosDir)) return { removed: false, reason: 'no-ios' };
  const complete = fs.existsSync(path.join(iosDir, 'App', 'Podfile'))
    && fs.existsSync(path.join(iosDir, 'App', 'App.xcodeproj', 'project.pbxproj'));
  if (complete) return { removed: false, reason: 'complete' };
  fs.rmSync(iosDir, { recursive: true, force: true });
  return { removed: true, reason: 'incomplete' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ios = cleanBrokenIos();
  if (ios.removed) console.log('[build] 壊れた ios/ を消しました（次の cap add ios で作り直します）');
  const { copied, missing } = buildWebDir();
  console.log(`[build] www/ へ ${copied.length} ファイルをコピーしました`);
  if (missing.length) {
    console.error(`[build] 見つかりません: ${missing.join(', ')}`);
    process.exitCode = 1;
  }
}
