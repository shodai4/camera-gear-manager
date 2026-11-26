import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMOB_APP_ID, ADMOB_BANNER_ID, ADMOB_TEST_APP_ID, ADMOB_TEST_BANNER_ID, ATT_STATUS,
  USE_TEST_ADS, bannerInitializeOptions, bannerLiftHeight, bannerShowOptions, clearBannerLift,
  ensureTrackingAuthorization, shouldShowAdBanner,
} from '../admob.js';
import { ADMOB_APP_ID as PLIST_ADMOB_APP_ID } from '../scripts/configure-ios.mjs';

test('いまはテスト広告で、Info.plist のアプリIDと一致する', () => {
  assert.equal(USE_TEST_ADS, true);
  assert.equal(ADMOB_APP_ID, ADMOB_TEST_APP_ID);
  assert.equal(ADMOB_BANNER_ID, ADMOB_TEST_BANNER_ID);
  assert.equal(ADMOB_APP_ID, PLIST_ADMOB_APP_ID);
  assert.equal(bannerInitializeOptions().initializeForTesting, true);
});

test('バナーは最下部・アダプティブ・画面幅いっぱい', () => {
  const options = bannerShowOptions();
  assert.equal(options.position, 'BOTTOM_CENTER');
  assert.equal(options.adSize, 'ADAPTIVE_BANNER');
  assert.equal(options.margin, 0);
  assert.equal(options.isTesting, true);
  assert.equal(options.adId, ADMOB_TEST_BANNER_ID);
});

test('Webブラウザでは広告を出さない（ネイティブだけ）', () => {
  assert.equal(shouldShowAdBanner({ native: false, hasPlugin: true }), false);
  assert.equal(shouldShowAdBanner({ native: true, hasPlugin: false }), false);
  assert.equal(shouldShowAdBanner({ native: true, hasPlugin: true }), true);
});

test('バナーの高さは予備値と範囲でならす', () => {
  assert.equal(bannerLiftHeight(0), 56);
  assert.equal(bannerLiftHeight('abc'), 56);
  assert.equal(bannerLiftHeight(5), 32);
  assert.equal(bannerLiftHeight(500), 120);
  assert.equal(bannerLiftHeight(58), 58);
});

test('余白の解除は CSS 変数を 0 にする', () => {
  const props = new Map();
  const doc = {
    documentElement: { style: { setProperty: (name, value) => props.set(name, value) } },
    body: { setAttribute: () => {} },
  };
  clearBannerLift(doc);
  assert.equal(props.get('--ad-h'), '0px');
});

test('許可済み・拒否済みのときは許可ダイアログを出さない', async () => {
  let asked = 0;
  const plugin = {
    trackingAuthorizationStatus: async () => ({ status: ATT_STATUS.DENIED }),
    requestTrackingAuthorization: async () => {
      asked += 1;
      return { status: ATT_STATUS.DENIED };
    },
  };
  const result = await ensureTrackingAuthorization({
    plugin,
    win: { Capacitor: { getPlatform: () => 'ios' } },
    wait: async () => {},
  });
  assert.equal(asked, 0);
  assert.equal(result.reason, 'already-denied');
});

test('まだ聞いていないときだけ聞き、答えを尊重する', async () => {
  let asked = 0;
  let status = ATT_STATUS.NOT_DETERMINED;
  const plugin = {
    trackingAuthorizationStatus: async () => ({ status }),
    requestTrackingAuthorization: async () => {
      asked += 1;
      status = ATT_STATUS.AUTHORIZED;
      return { status };
    },
  };
  const result = await ensureTrackingAuthorization({
    plugin,
    win: { Capacitor: { getPlatform: () => 'ios' } },
    wait: async () => {},
    settleMs: 0,
  });
  assert.equal(asked, 1);
  assert.equal(result.status, ATT_STATUS.AUTHORIZED);
  assert.equal(result.reason, 'answered-authorized');
});

test('Android・Webでは iOS の許可ダイアログを出さない', async () => {
  const plugin = {
    trackingAuthorizationStatus: async () => ({ status: ATT_STATUS.NOT_DETERMINED }),
    requestTrackingAuthorization: async () => {
      throw new Error('should not be called');
    },
  };
  const result = await ensureTrackingAuthorization({
    plugin,
    win: { Capacitor: { getPlatform: () => 'android' } },
    wait: async () => {},
  });
  assert.equal(result.reason, 'not-ios-android');
});
