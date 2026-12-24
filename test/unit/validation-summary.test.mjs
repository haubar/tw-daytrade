import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_SAMPLE, fmtPct, fmtYuan, fourFactorSummary, headline, mergeMonthly, nextdaySummary, per10k, statsOf, trendSummary, verdictOf,
} from '../../src/validation/lib/summary.js';

test('statsOf：次數、平均、中位數、賺的比例；忽略非數字；空的回 null 不回 0', () => {
  assert.deepEqual(statsOf([1, -2, 3, null, NaN]), { n: 3, avg: 0.67, median: 1, winRate: 66.67 });
  assert.deepEqual(statsOf([1, -1, 2, -3]), { n: 4, avg: -0.25, median: 0, winRate: 50 });
  assert.deepEqual(statsOf([]), { n: 0, avg: null, median: null, winRate: null });
});

test('verdictOf：樣本不足、賠錢、平均賺但中位數不賺、有賺', () => {
  assert.equal(verdictOf({ n: MIN_SAMPLE - 1, avg: 5, median: 5 }).tone, 'muted');
  assert.equal(verdictOf({ n: 200, avg: -0.41, median: -0.9 }).tone, 'loss');
  assert.equal(verdictOf({ n: 200, avg: 0.3, median: -0.1 }).tone, 'warn');
  assert.equal(verdictOf({ n: 200, avg: 0.3, median: 0.2 }).tone, 'win');
  assert.equal(verdictOf({ n: 200, avg: null }).tone, 'muted');
});

test('per10k、fmtPct、fmtYuan', () => {
  assert.equal(per10k(-0.41), -41);
  assert.equal(per10k(null), null);
  assert.equal(fmtPct(0.37), '+0.37%');
  assert.equal(fmtPct(-0.41), '−0.41%');
  assert.equal(fmtPct(-0.001), '0.00%');
  assert.equal(fmtPct(null), '—');
  assert.equal(fmtYuan(-41), '賠 41 元');
  assert.equal(fmtYuan(1200), '賺 1,200 元');
  assert.equal(fmtYuan(null), '—');
});

const historyIndex = {
  generatedAt: '2026-12-24T10:00:00Z',
  items: [
    { date: '2026-12-24', backtest: null },
    { date: '2026-12-02', backtest: { long: { tradeReturns: [2, -1], adv: { tradeReturns: [] } }, short: { tradeReturns: [0.5], adv: null } } },
    { date: '2026-11-28', backtest: { long: { tradeReturns: [-3], adv: { tradeReturns: [1] } }, short: null } },
    // 舊格式：沒有 long／short，只有多方欄位
    { date: '2026-11-27', backtest: { tradeReturns: [1] } },
  ],
};

test('fourFactorSummary：依日期排序、整段與逐月、舊格式當多方、沒有資料的系列不列', () => {
  const { rows, monthly } = fourFactorSummary(historyIndex);
  assert.deepEqual(rows.map((r) => r.id), ['ff-long', 'ff-long-adv', 'ff-short']);
  const long = rows[0];
  assert.deepEqual([long.from, long.to, long.n, long.avg, long.median], ['2026-11-27', '2026-12-02', 4, -0.25, 0]);
  assert.deepEqual(monthly['ff-long'].map((m) => [m.month, m.n, m.avg]), [['2026-11', 2, -1], ['2026-12', 2, 0.5]]);
  assert.deepEqual(rows[1].from, '2026-11-28');
  assert.deepEqual(fourFactorSummary(null), { rows: [], monthly: {} });
});

const report = {
  generatedAt: '2026-12-24T10:50:00Z', costPct: 0.435, from: '2026-01-02', to: '2026-12-23',
  groups: {
    control: [
      { key: 'CONTROL', segment: 'all', entered: 2772, winRate: 31.17, avgNetPct: -0.8, medianNetPct: -1.1 },
      { key: 'CONTROL', segment: 'live', entered: 95, winRate: 31.58, avgNetPct: -0.5 },
      { key: 'S1_ACTIONABLE', segment: 'all', entered: 986, winRate: 38, avgNetPct: -0.41 },
    ],
  },
  monthly: { S1_ACTIONABLE: [{ month: '2026-01', entered: 80, avgNetPct: -0.2, medianNetPct: -0.5, winRate: 40 }], CONTROL: [] },
  trend: [{ key: 'S3:bullish', name: '投信認養', direction: 'bullish', count: 94, r20: { n: 85, avg: 5.94, median: 0.67 } }],
};

test('nextdaySummary：建議要做的 vs 對照組，只取 all；舊報表沒有中位數寫 null', () => {
  const s = nextdaySummary(report);
  assert.deepEqual(s.rows.map((r) => r.id), ['nd-actionable', 'nd-control']);
  const a = s.rows[0];
  assert.deepEqual([a.n, a.avg, a.median, a.control.avg, a.stopped], [986, -0.41, null, -0.8, null]);
  assert.equal(s.rows[1].reference, true);
  assert.deepEqual(s.monthly['nd-actionable'], [{ month: '2026-01', n: 80, avg: -0.2, median: -0.5, winRate: 40 }]);
  // 舊報表沒有 monthly：回 null，畫面顯示「之後才會有」
  assert.equal(nextdaySummary({ ...report, monthly: undefined }).monthly['nd-actionable'], null);
  assert.deepEqual(nextdaySummary(null).rows, []);
});

test('trendSummary：取 20 日、方向白話', () => {
  assert.deepEqual(trendSummary(report), [{ key: 'S3:bullish', name: '投信認養（偏多）', direction: 'bullish', count: 94, n: 85, avg: 5.94, median: 0.67 }]);
  assert.deepEqual(trendSummary(null), []);
});

test('headline：對照組與樣本不足不算；全部賠錢時提醒不要當買賣建議', () => {
  const rows = [
    { n: 986, avg: -0.41, median: -0.9 },
    { n: 2772, avg: -0.8, reference: true },
    { n: 50, avg: 3 },
  ];
  const h = headline(rows);
  assert.deepEqual([h.judged, h.winning], [1, 0]);
  assert.match(h.text, /都沒有賺錢/);
  assert.equal(headline([{ n: 200, avg: 0.5, median: 0.3 }]).winning, 1);
  assert.equal(headline([]), null);
});

test('mergeMonthly：月份聯集排序，缺的月份寫 null', () => {
  const rows = mergeMonthly({ a: [{ month: '2026-12', avg: 1, n: 3 }], b: [{ month: '2026-11', avg: -1, n: 2 }] });
  assert.deepEqual(rows, [
    { month: '2026-11', values: { a: null, b: { avg: -1, n: 2 } } },
    { month: '2026-12', values: { a: { avg: 1, n: 3 }, b: null } },
  ]);
  assert.deepEqual(mergeMonthly({ a: null }), []);
});
