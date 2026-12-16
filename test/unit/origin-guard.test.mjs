import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSameSiteRequest, rejectCrossSite } from '../../netlify/functions/lib/origin-guard.mjs';
import sharedWatchlist from '../../netlify/functions/shared-watchlist.mjs';
import backfillHistory from '../../netlify/functions/backfill-history.mjs';

const PROD = 'https://tw-daytrade.netlify.app/.netlify/functions/shared-watchlist';
const PREVIEW = 'https://deploy-preview-3--tw-daytrade.netlify.app/.netlify/functions/shared-watchlist';
const LOCAL = 'http://localhost:8888/.netlify/functions/shared-watchlist';
const req = (url, headers = {}, method = 'POST', body) => new Request(url, { method, headers, body });

test('有 Origin：同網域、正式網域放行，其他網站擋掉', () => {
  assert.equal(isSameSiteRequest(req(PROD, { origin: 'https://tw-daytrade.netlify.app' })), true);
  assert.equal(isSameSiteRequest(req(PREVIEW, { origin: 'https://deploy-preview-3--tw-daytrade.netlify.app' })), true);
  assert.equal(isSameSiteRequest(req(PREVIEW, { origin: 'https://tw-daytrade.netlify.app' })), true);
  assert.equal(isSameSiteRequest(req(PROD, { origin: 'https://evil.example' })), false);
  assert.equal(isSameSiteRequest(req(PROD, { origin: 'https://tw-daytrade.netlify.app.evil.example' })), false);
  assert.equal(isSameSiteRequest(req(PROD, { origin: 'null' })), false);
});

test('localhost 的 Origin 只在函式本身也在本機（netlify dev）時放行', () => {
  assert.equal(isSameSiteRequest(req(LOCAL, { origin: 'http://localhost:5173' })), true);
  assert.equal(isSameSiteRequest(req(PROD, { origin: 'http://localhost:5173' })), false);
});

test('沒有 Origin：看 Sec-Fetch-Site，curl（沒有標頭）擋掉', () => {
  assert.equal(isSameSiteRequest(req(PROD, { 'sec-fetch-site': 'same-origin' }, 'GET')), true);
  assert.equal(isSameSiteRequest(req(PROD, { 'sec-fetch-site': 'none' }, 'GET')), true); // 自己在網址列打開
  assert.equal(isSameSiteRequest(req(PROD, { 'sec-fetch-site': 'cross-site' }, 'GET')), false);
  assert.equal(isSameSiteRequest(req(PROD, { 'sec-fetch-site': 'same-site' }, 'GET')), false);
  assert.equal(isSameSiteRequest(req(PROD, {}, 'GET')), false);
});

test('rejectCrossSite 回 403 與中文說明', async () => {
  assert.equal(rejectCrossSite(req(PROD, { origin: 'https://tw-daytrade.netlify.app' })), null);
  const r = rejectCrossSite(req(PROD, { origin: 'https://evil.example' }));
  assert.equal(r.status, 403);
  assert.match((await r.json()).error, /本站/);
});

test('shared-watchlist：跨站新增、刪除回 403，且在讀 body 之前就擋掉', async () => {
  const bad = { origin: 'https://evil.example', 'content-type': 'application/json' };
  assert.equal((await sharedWatchlist(req(PROD, bad, 'POST', '{"code":"2330"}'))).status, 403);
  assert.equal((await sharedWatchlist(req(PROD, bad, 'DELETE', '{"code":"2330"}'))).status, 403);
  // 本站來源會往下走：body 不是 JSON 時回 400（證明通過檢查，且不會真的寫入）
  const ok = await sharedWatchlist(req(PROD, { origin: 'https://tw-daytrade.netlify.app' }, 'POST', 'not json'));
  assert.equal(ok.status, 400);
});

test('backfill-history：沒有瀏覽器標頭（curl）回 403', async () => {
  const r = await backfillHistory(req('https://tw-daytrade.netlify.app/.netlify/functions/backfill-history', {}, 'GET'));
  assert.equal(r.status, 403);
});
