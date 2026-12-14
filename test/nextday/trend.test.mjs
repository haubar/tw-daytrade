// M4 趨勢參考標籤
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  consolidatingOrBreakout, forwardReturns, isS3, isS4, isS5a, isS5b, ma, seriesByCode, toLite, trendTags,
} from '../../netlify/functions/lib/nextday/strategies/trend.mjs';
import { summarizeTrend, updateTrendReturns } from '../../netlify/functions/lib/nextday/outcome.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import config from '../../config/nextday.json' with { type: 'json' };

const C = config.trend;
const date = (i) => `2026-11-${String(i + 1).padStart(2, '0')}`;
/** 產生 n 日序列；f(i) 覆寫欄位。預設：股價緩漲、量 100 萬股、無法人、融資 1 萬張。 */
const mk = (n, f = () => ({})) =>
  Array.from({ length: n }, (_, i) => ({
    date: date(i), close: 100 + i * 0.5, high: 101 + i * 0.5, low: 99 + i * 0.5, volume: 1_000_000,
    trustNet: 0, foreignNet: 0, marginBal: 10000, shortBal: 100, changePct: 0.5, ...f(i),
  }));

test('ma：資料不足回 null', () => {
  const s = mk(25);
  assert.equal(ma(s, 18, 20), null);
  assert.equal(ma(s, 19, 20), 104.75);
});

test('S3 投信認養：連買 3 日、占量 ≥5%、20 日線上揚；外資同買加註', () => {
  const s = mk(30, (i) => (i >= 27 ? { trustNet: 60_000, foreignNet: 10_000 } : {}));
  const r = isS3(s, 29, C.s3);
  assert.ok(r);
  assert.deepEqual(r.extra, ['外資同買']);
  // 只連買 2 日 → 不成立
  assert.equal(isS3(mk(30, (i) => (i >= 28 ? { trustNet: 60_000 } : {})), 29, C.s3), false);
  // 占量不足 5%
  assert.equal(isS3(mk(30, (i) => (i >= 27 ? { trustNet: 10_000 } : {})), 29, C.s3), false);
  // 歷史不足 → null
  assert.equal(isS3(mk(10), 9, C.s3), null);
});

test('S4 籌碼集中：5 日 >10%、20 日 >5%、盤整；20 日未抓 → 待補', () => {
  const flat = mk(25, () => ({ close: 100, high: 102, low: 98 }));
  assert.equal(consolidatingOrBreakout(flat, 24, C.s4), '20 日盤整');
  assert.deepEqual(isS4(flat, 24, C.s4, 12, 6).extra, []);
  assert.deepEqual(isS4(flat, 24, C.s4, 12, null).extra, ['20 日待補']);
  assert.equal(isS4(flat, 24, C.s4, 12, 3), false);
  assert.equal(isS4(flat, 24, C.s4, 8, 6), false);
  assert.equal(isS4(flat, 24, C.s4, null, 6), null);
  // 大幅上漲但收盤剛突破前 20 日高點
  const up = mk(25, (i) => ({ close: 100 + i * 2, high: 100 + i * 2 + 1, low: 100 + i * 2 - 1 }));
  up[24] = { ...up[24], close: 200 };
  assert.equal(consolidatingOrBreakout(up, 24, C.s4), '剛突破 20 日高點');
});

test('S5a 軋空：券資比 ≥30%、融券增、創 20 日高', () => {
  const s = mk(25, (i) => ({ shortBal: 3000 + i * 10, marginBal: 9000 }));
  assert.ok(isS5a(s, 24, C.s5a));
  assert.equal(isS5a(mk(25, () => ({ shortBal: 1000, marginBal: 9000 })), 24, C.s5a), false);
});

test('S5b 籌碼沉澱：融資 5 日減 ≥8%、不破低、法人由賣轉買', () => {
  const s = mk(25, (i) => ({ marginBal: 10000 - i * 200, trustNet: i === 24 ? 50_000 : -10_000, foreignNet: 0 }));
  assert.ok(isS5b(s, 24, C.s5b));
  // 今天破低 → 不成立
  const broken = s.map((d, i) => (i === 24 ? { ...d, low: 50 } : d));
  assert.equal(isS5b(broken, 24, C.s5b), false);
});

test('轉弱：10 日內標過 S3，今天投信連賣 2 日 → S3 轉弱', () => {
  const s = mk(30, (i) => {
    if (i >= 23 && i <= 25) return { trustNet: 60_000 };
    if (i >= 28) return { trustNet: -20_000 };
    return {};
  });
  const tags = trendTags({ series: s }, C);
  const s3 = tags.find((t) => t.id === 'S3');
  assert.equal(s3.direction, 'weakening');
  assert.ok(s3.reasons.includes('投信連賣 2 日'));
  assert.match(s3.flags[0], /曾標投信認養/);
});

test('轉弱：過去訊號標過 S4，今天 5 日集中度轉負', () => {
  const s = mk(25);
  const tags = trendTags({ series: s, conc5: -3, pastS4Dates: [date(20)] }, C);
  assert.deepEqual(tags.map((t) => [t.id, t.direction]), [['S4', 'weakening']]);
  // 超過 10 日以前的 S4 不算
  assert.deepEqual(trendTags({ series: s, conc5: -3, pastS4Dates: [date(5)] }, C), []);
});

test('沒有條件成立 → 空陣列；標籤不含未來資料', () => {
  assert.deepEqual(trendTags({ series: mk(30) }, C), []);
  assert.deepEqual(trendTags({ series: [] }, C), []);
});

test('toLite／seriesByCode 來回轉換', () => {
  const stocks = [{ code: '1111', close: 10, high: 11, low: 9, volume: 1000, trustNet: 5, foreignNet: null, marginBal: 1, shortBal: 0, changePct: 1, name: 'x' }];
  const m = seriesByCode([{ date: '2026-12-01', lite: toLite(stocks) }, { date: '2026-12-02', lite: null }]);
  assert.deepEqual(m.get('1111'), [{ date: '2026-12-01', close: 10, high: 11, low: 9, volume: 1000, trustNet: 5, foreignNet: null, marginBal: 1, shortBal: 0, changePct: 1 }]);
});

test('forwardReturns 與 summarizeTrend', () => {
  const s = mk(30, (i) => ({ close: 100 + i }));
  assert.deepEqual(forwardReturns(s, date(0), [5, 10, 40]), { r5: 5, r10: 10, r40: null });
  const rows = summarizeTrend({
    '2026-11-01': { 1111: { tags: [{ id: 'S3', name: '投信認養', direction: 'bullish' }], r5: 2, r10: null } },
    '2026-11-02': { 2222: { tags: [{ id: 'S3', name: '投信認養', direction: 'bullish' }], r5: 4, r10: 1 } },
  }, [5, 10]);
  assert.deepEqual(rows, [{ key: 'S3:bullish', id: 'S3', name: '投信認養', direction: 'bullish', count: 2, r5: { n: 2, avg: 3, median: 3 }, r10: { n: 1, avg: 1, median: 1 } }]);
});

test('updateTrendReturns：由 lite 計算，缺 lite 時從 stocks 補寫', async () => {
  const store = memoryStore();
  const dates = Array.from({ length: 6 }, (_, i) => `2026-12-0${i + 1}`);
  const idx = { dates: Object.fromEntries(dates.map((d) => [d, { tradingDay: true }])) };
  idx.dates[dates[0]].signals = { count: 1 };
  await store.setJSON(keys.index, idx);
  await store.setJSON(keys.signals(dates[0]), { date: dates[0], signals: [{ code: '1111', name: 'x', trendTags: [{ id: 'S3', name: '投信認養', direction: 'bullish' }] }] });
  for (const [i, d] of dates.entries()) await store.setJSON(keys.stocks(d), [{ code: '1111', close: 100 + i }]);
  const cfg = { trend: { ...C, horizons: [5, 10] } };
  const r = await updateTrendReturns({ store, config: cfg, upTo: dates[5] });
  assert.equal(r.updated, 1);
  const saved = await store.get(keys.trendReturns, { type: 'json' });
  assert.deepEqual(saved[dates[0]]['1111'], { name: 'x', tags: [{ id: 'S3', name: '投信認養', direction: 'bullish' }], r5: 5, r10: null });
  assert.ok(await store.get(keys.lite(dates[3]), { type: 'json' }));
});
