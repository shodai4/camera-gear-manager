import test from 'node:test';
import assert from 'node:assert/strict';
import { blankState, createItem } from '../core.js';
import {
  MAX_SYNC_BYTES, byteLength, canSync, cloudBackupText, cloudStatusText, decideStartup,
  parseCloudBackup, savedAtLabel,
} from '../icloud.js';

function stateWithData() {
  const state = blankState();
  state.items.push(createItem({ id: 'i1', name: 'α7 IV', price: 298000, jan: '4900000000016' }));
  state.decks.push({
    id: 'd1', name: '取材用', presetId: 'interview', entries: [{ itemId: 'i1', qty: 1 }],
    checked: [], memo: '', createdAt: 'x', updatedAt: 'x',
  });
  state.updatedAt = '2026-11-27T00:00:00.000Z';
  return state;
}

test('iCloudバックアップは保存時刻と件数を持つ', () => {
  const text = cloudBackupText(stateWithData(), { now: new Date('2026-11-27T03:00:00Z') });
  const data = JSON.parse(text);
  assert.equal(data.savedAt, '2026-11-27T03:00:00.000Z');
  assert.equal(data.itemCount, 1);
  assert.equal(data.deckCount, 1);
  assert.equal(data.items[0].name, 'α7 IV');
  assert.equal(data.decks[0].name, '取材用');
});

test('iCloudから戻した文字列は状態として読める', () => {
  const text = cloudBackupText(stateWithData(), { now: new Date('2026-11-27T03:00:00Z') });
  const cloud = parseCloudBackup(text);
  assert.ok(cloud);
  assert.equal(cloud.items, 1);
  assert.equal(cloud.decks, 1);
  assert.equal(cloud.state.items[0].name, 'α7 IV');
  assert.equal(parseCloudBackup(''), null);
  assert.equal(parseCloudBackup('{broken'), null);
  assert.equal(parseCloudBackup('{"items":[]}'), null);
});

test('800KBを超えるバックアップは送らない', () => {
  assert.equal(canSync('').ok, false);
  assert.equal(canSync('あいうえお').ok, true);
  assert.equal(byteLength('あ'), 3);
  const huge = 'あ'.repeat(Math.ceil(MAX_SYNC_BYTES / 3) + 10);
  const result = canSync(huge);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'too-large');
});

test('起動時の判断: 初回・新しい方・送るだけ', () => {
  const local = stateWithData();
  const cloud = { items: 1, savedAt: '2026-11-27T00:00:00.000Z', stateUpdatedAt: '2026-11-27T00:00:00.000Z' };
  assert.equal(decideStartup({ fresh: true, cloud, local: { ...local, items: [], decks: [] } }).action, 'restore');
  assert.equal(decideStartup({ fresh: false, cloud, local: { ...local, updatedAt: '2026-11-20T00:00:00.000Z' } }).action, 'pull');
  assert.equal(decideStartup({ fresh: false, cloud, local }).action, 'push');
  assert.equal(decideStartup({ fresh: true, cloud: null, local }).action, 'none');
  assert.equal(decideStartup({ fresh: false, cloud: null, local }).action, 'push');
});

test('設定に出す状態文（Web・未サインイン・保存済み）', () => {
  assert.match(cloudStatusText({ native: false }), /iPhoneアプリ/);
  assert.match(cloudStatusText({ native: true, available: false, reason: 'no-plugin' }), /更新/);
  assert.match(cloudStatusText({ native: true, available: false }), /サインイン/);
  assert.match(cloudStatusText({ native: true, available: true, savedAt: '2026-11-27T03:00:00Z' }), /iCloudに自動保存/);
  assert.match(cloudStatusText({ native: true, available: true, pending: true }), /新しいバックアップ/);
});

test('保存時刻の短い表示', () => {
  assert.equal(savedAtLabel('2026-11-27T03:04:00Z').length > 0, true);
  assert.equal(savedAtLabel('broken'), '');
});
