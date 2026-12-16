// 月營收（lib/monthly-revenue.mjs）：解析官方 openapi、失敗標示未知、不補 0。
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  REVENUE_FORMULA_VERSION, REVENUE_SOURCES, clearRevenueCache, getMonthlyRevenue, parsePeriod, parseRevenueRow,
} from '../../netlify/functions/lib/monthly-revenue.mjs';

// 欄位照抄 2026-12-16 實際回應（上市 t187ap05_L、上櫃 mopsfin_t187ap05_O 欄位相同）
const row = (code, extra = {}) => ({
  出表日期: '1151215', 資料年月: '11511', 公司代號: code, 公司名稱: '台泥', 產業別: '水泥工業',
  '營業收入-當月營收': '13955298', '營業收入-上月營收': '16357176', '營業收入-去年當月營收': '13121753',
  '營業收入-上月比較增減(%)': '-14.683940553063684', '營業收入-去年同月增減(%)': '6.352390568546748',
  '累計營業收入-當月累計營收': '143360999', '累計營業收入-去年累計營收': '136442298',
  '累計營業收入-前期比較增減(%)': '5.070788971906644', 備註: '-', ...extra,
});

const fakeFetch = (handlers) => {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const h = handlers[url];
    if (!h) throw new Error(`unexpected ${url}`);
    if (h === 'timeout') throw new Error('The operation was aborted due to timeout');
    return { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(h)).buffer };
  };
  return { impl, calls };
};

beforeEach(() => clearRevenueCache());

test('parsePeriod：民國年月轉西元，格式錯回 null', () => {
  assert.equal(parsePeriod('11511'), '2026-11');
  assert.equal(parsePeriod('11513'), null);
  assert.equal(parsePeriod(''), null);
});

test('parseRevenueRow：數字轉好、百分比取兩位；空欄位是 null 不是 0', () => {
  const r = parseRevenueRow(row('1101'), 'TWSE');
  assert.equal(r.period, '2026-11');
  assert.equal(r.publishedOn, '2026-12-15');
  assert.equal(r.revenueK, 13955298);
  assert.equal(r.momPct, -14.68);
  assert.equal(r.yoyPct, 6.35);
  assert.equal(r.note, null);
  const empty = parseRevenueRow(row('1101', { '營業收入-去年同月增減(%)': '', '營業收入-當月營收': '--' }), 'TWSE');
  assert.equal(empty.yoyPct, null);
  assert.equal(empty.revenueK, null);
  assert.equal(parseRevenueRow({ 公司代號: '1101' }, 'TWSE'), null);
});

test('getMonthlyRevenue：上市找得到 → ok，帶來源、單位、公式版本', async () => {
  const { impl } = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')] });
  const r = await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: impl, now: 1 });
  assert.equal(r.status, 'ok');
  assert.equal(r.market, 'TWSE');
  assert.equal(r.unit, '仟元');
  assert.equal(r.formulaVersion, REVENUE_FORMULA_VERSION);
  assert.deepEqual(r.unknowns, []);
});

test('getMonthlyRevenue：市場欄位寫上市但其實是上櫃 → 會再查上櫃', async () => {
  const { impl, calls } = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')], [REVENUE_SOURCES.TPEx.url]: [row('8069')] });
  const r = await getMonthlyRevenue('8069', 'TWSE', { fetchImpl: impl, now: 1 });
  assert.equal(r.status, 'ok');
  assert.equal(r.market, 'TPEx');
  assert.equal(calls.length, 2);
});

test('getMonthlyRevenue：逾時 → unknown 並說明「不代表沒有營收」，不丟錯', async () => {
  const { impl } = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: 'timeout', [REVENUE_SOURCES.TPEx.url]: [row('8069')] });
  const r = await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: impl, now: 1 });
  assert.equal(r.status, 'unknown');
  assert.match(r.reason, /不代表沒有營收/);
  assert.equal(r.revenueK, undefined);
});

test('getMonthlyRevenue：兩邊清單都沒有這檔 → unknown（可能還沒公布）', async () => {
  const { impl } = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')], [REVENUE_SOURCES.TPEx.url]: [] });
  const r = await getMonthlyRevenue('0050', null, { fetchImpl: impl, now: 1 });
  assert.equal(r.status, 'unknown');
  assert.match(r.reason, /還沒公布/);
});

test('getMonthlyRevenue：回應不是清單 → unknown；成功結果會快取', async () => {
  const bad = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: { error: 'x' }, [REVENUE_SOURCES.TPEx.url]: [] });
  assert.equal((await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: bad.impl, now: 1 })).status, 'unknown');
  clearRevenueCache();
  const good = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')] });
  await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: good.impl, now: 1 });
  await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: good.impl, now: 2 });
  assert.equal(good.calls.length, 1);
});

// 假 Blobs store
const fakeStore = () => {
  const data = new Map();
  return { data, setJSON: async (k, v) => data.set(k, JSON.parse(JSON.stringify(v))), get: async (k) => data.get(k) ?? null };
};

test('備援：抓成功會存進 Blobs；之後官方逾時改用存下的清單並註明', async () => {
  const store = fakeStore();
  const ok = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')], [REVENUE_SOURCES.TPEx.url]: [] });
  const first = await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: ok.impl, store, now: Date.parse('2026-12-16T10:00:00Z') });
  assert.equal(first.status, 'ok');
  assert.equal(first.fromBackup, false);
  assert.ok(store.data.has('latest-TWSE'));

  clearRevenueCache();
  const down = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: 'timeout', [REVENUE_SOURCES.TPEx.url]: 'timeout' });
  const r = await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: down.impl, store, now: Date.parse('2026-12-17T10:00:00Z') });
  assert.equal(r.status, 'ok');
  assert.equal(r.fromBackup, true);
  assert.equal(r.revenueK, 13955298);
  assert.match(r.source, /官方暫時讀不到，改用 2026-12-16 存下的清單/);
});

test('備援：沒有存過的清單時，官方失敗仍是 unknown，不補 0', async () => {
  const down = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: 'timeout', [REVENUE_SOURCES.TPEx.url]: 'timeout' });
  const r = await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: down.impl, store: fakeStore() });
  assert.equal(r.status, 'unknown');
  assert.match(r.reason, /不代表沒有營收/);
});

test('備援：Blobs 本身出錯也不影響查詢', async () => {
  const broken = { setJSON: async () => { throw new Error('blobs down'); }, get: async () => { throw new Error('blobs down'); } };
  const ok = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: [row('1101')], [REVENUE_SOURCES.TPEx.url]: [] });
  assert.equal((await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: ok.impl, store: broken })).status, 'ok');
  clearRevenueCache();
  const down = fakeFetch({ [REVENUE_SOURCES.TWSE.url]: 'timeout', [REVENUE_SOURCES.TPEx.url]: 'timeout' });
  assert.equal((await getMonthlyRevenue('1101', 'TWSE', { fetchImpl: down.impl, store: broken })).status, 'unknown');
});
