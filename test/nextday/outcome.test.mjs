// M3 結果回填與統計
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReport, compactOutcome, computeOutcome, costPct, loadReportDays, outcomeDay, selectControl, summarize, summarizeMonthly } from '../../netlify/functions/lib/nextday/outcome.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import config from '../../config/nextday.json' with { type: 'json' };

const E = config.entry;
const C = config.outcome;
const sig = (strategy, extra = {}) => ({ code: '1111', name: '測試', strategy, label: 'x', riskLevel: 'low', position: 'full', marketState: 'bullish', ...extra });
const next = (o) => ({ prevClose: 100, open: 101, high: 104, low: 100, close: 103, ...o });

test('成本：0.1425% × 2 ＋ 0.15% ＝ 0.435%', () => {
  assert.equal(costPct(C), 0.435);
});

test('做多：開盤在區間、未停損 → 收盤出場、扣成本', () => {
  const o = computeOutcome(sig('S1'), next({}), E, C);
  assert.equal(o.entered, true);
  assert.equal(o.gapPct, 1);
  assert.equal(o.stopped, false);
  assert.equal(o.grossPct, 1.98); // (103 − 101) ÷ 101
  assert.equal(o.netPct, 1.55);
  assert.equal(o.win, true);
  assert.deepEqual(o.flags, ['近似']);
});

test('做多：最低碰到 3% 停損 → 一律算停損（保守）', () => {
  const o = computeOutcome(sig('S1'), next({ low: 97.9, close: 105 }), E, C);
  assert.equal(o.stopped, true);
  assert.equal(o.exitPrice, 97.97);
  assert.equal(o.grossPct, -3);
  assert.equal(o.netPct, -3.44);
  assert.equal(o.win, false);
});

test('做多：開盤不在 −1%～+3% 或超過 +6% → 未進場', () => {
  assert.equal(computeOutcome(sig('S1'), next({ open: 104 }), E, C).skipReason, '開盤不在進場區間');
  assert.equal(computeOutcome(sig('S1'), next({ open: 98.5 }), E, C).skipReason, '開盤不在進場區間');
  assert.equal(computeOutcome(sig('S1'), next({ open: 107 }), E, C).skipReason, '開盤超過 +6%');
});

test('放空：開盤 +2%～+6% 進場；最高碰到 3% 停損', () => {
  const ok = computeOutcome(sig('S2'), next({ open: 104, high: 105, low: 100, close: 101 }), E, C);
  assert.equal(ok.side, 'short');
  assert.equal(ok.entered, true);
  assert.equal(ok.grossPct, 2.88); // (104 − 101) ÷ 104
  const stop = computeOutcome(sig('S2'), next({ open: 104, high: 107.2, close: 100 }), E, C);
  assert.equal(stop.stopped, true);
  assert.equal(stop.grossPct, -3);
  assert.equal(computeOutcome(sig('S2'), next({ open: 101 }), E, C).skipReason, '開盤不在進場區間');
});

test('NONE 與 T+1 無行情', () => {
  const n = computeOutcome(sig('NONE'), next({}), E, C);
  assert.equal(n.entered, false);
  assert.equal(n.skipReason, '非 S1／S2');
  assert.equal(n.o2cPct, 1.98); // 仍記錄 T+1 價格
  assert.equal(computeOutcome(sig('S1'), undefined, E, C).skipReason, 'T+1 無行情');
});

test('對照組：量價與資格符合、沒有觀察分點大買', () => {
  const base = { volume: 5_000_000, changePct: 7, dayTradeEligible: true, disposal: [] };
  const stocks = [
    { ...base, code: 'A' },
    { ...base, code: 'B' }, // 有分點大買 → 不是對照組
    { ...base, code: 'C', dayTradeEligible: false },
    { ...base, code: 'D', disposal: [{ from: '2026-12-11', to: '2026-12-17' }] },
    { ...base, code: 'E', changePct: 4 },
    { ...base, code: 'F', close: 1200 }, // 千金股
  ];
  const branches = [{ code: 'B', side: 'buy', netLots: 800, netAmtK: null }];
  assert.deepEqual(selectControl({ stocks, branches, tradeDate: '2026-12-11' }, config.pool).map((s) => s.code), ['A']);
});

test('summarize：只算進場的，樣本不足標示', () => {
  const rows = [
    { entered: true, netPct: 1, win: true, stopped: false },
    { entered: true, netPct: -3.44, win: false, stopped: true },
    { entered: false, netPct: null },
  ];
  assert.deepEqual(summarize('S1', 'all', rows, 100), {
    key: 'S1', segment: 'all', count: 3, entered: 2, wins: 1, winRate: 50, avgNetPct: -1.22, medianNetPct: -1.22, maxLossPct: -3.44, sumNetPct: -2.44, stopped: 1, sample: '不足',
  });
});

test('summarizeMonthly：依月份分組、只算進場、月份排序', () => {
  const rows = [
    { date: '2026-12-01', entered: true, netPct: 2, win: true },
    { date: '2026-11-30', entered: true, netPct: -1, win: false },
    { date: '2026-11-03', entered: true, netPct: 3, win: true },
    { date: '2026-11-04', entered: true, netPct: -0.5, win: false },
    { date: '2026-11-05', entered: false, netPct: null },
  ];
  assert.deepEqual(summarizeMonthly(rows), [
    { month: '2026-11', entered: 3, wins: 1, winRate: 33.33, avgNetPct: 0.5, medianNetPct: -0.5 },
    { month: '2026-12', entered: 1, wins: 1, winRate: 100, avgNetPct: 2, medianNetPct: 2 },
  ]);
  assert.deepEqual(summarizeMonthly([]), []);
});

test('buildReport：分組、即時與歷史分開、對照組', () => {
  const day = (date, historical) => ({
    date,
    outcomes: [
      { ...computeOutcome(sig('S1', { historical }), next({}), E, C) },
      { ...computeOutcome(sig('NONE', { historical }), next({}), E, C) },
    ],
    control: [computeOutcome(sig('CONTROL', { historical }), next({ low: 97 }), E, C)],
  });
  const rep = buildReport([day('2026-12-09', true), day('2026-12-10', false)], { configVersion: 'v', cfg: C });
  const s1 = rep.groups.strategy.filter((r) => r.key === 'S1');
  assert.deepEqual(s1.map((r) => [r.segment, r.entered]), [['all', 2], ['live', 1], ['historical', 1]]);
  const ctrl = rep.groups.control.find((r) => r.key === 'CONTROL' && r.segment === 'all');
  assert.equal(ctrl.stopped, 2);
  assert.equal(rep.groups.control.find((r) => r.key === 'S1_ACTIONABLE' && r.segment === 'all').entered, 2);
  assert.deepEqual(rep.groups.position.filter((r) => r.segment === 'all').map((r) => r.key), ['full']);
  assert.equal(rep.days, 2);
  assert.equal(rep.recent.length, 2);
  assert.deepEqual(rep.monthly.S1_ACTIONABLE.map((m) => [m.month, m.entered]), [['2026-12', 2]]);
  assert.deepEqual(rep.monthly.CONTROL.map((m) => m.month), ['2026-12']);
});

test('outcomeDay：T+1 未收集時跳過；收集後寫入結果與索引', async () => {
  const store = memoryStore();
  const stock = { code: '1111', name: '測試', volume: 5_000_000, changePct: 7, dayTradeEligible: true, disposal: [] };
  await store.setJSON(keys.signals('2026-12-10'), { date: '2026-12-10', tradeDate: '2026-12-11', historical: false, market: { state: 'bullish' }, signals: [sig('S1')] });
  await store.setJSON(keys.stocks('2026-12-10'), [stock, { ...stock, code: '2222' }]);
  await store.setJSON(keys.branches('2026-12-10'), [{ code: '1111', side: 'buy', netLots: 900, netAmtK: null }]);
  await store.setJSON(keys.index, { dates: { '2026-12-10': { tradingDay: true, signals: {} } } });
  assert.match((await outcomeDay('2026-12-10', { store, config })).skipped, /尚未收集/);

  await store.setJSON(keys.stocks('2026-12-11'), [{ code: '1111', ...next({}) }, { code: '2222', ...next({ close: 99 }) }]);
  const idx = await store.get(keys.index, { type: 'json' });
  idx.dates['2026-12-11'] = { tradingDay: true };
  await store.setJSON(keys.index, idx);
  const r = await outcomeDay('2026-12-10', { store, config });
  assert.deepEqual([r.count, r.entered, r.control], [1, 1, 1]);
  const day = await store.get(keys.outcomes('2026-12-10'), { type: 'json' });
  assert.equal(day.outcomes[0].netPct, 1.55);
  assert.equal(day.control[0].code, '2222');
  assert.equal((await store.get(keys.index, { type: 'json' })).dates['2026-12-10'].outcomes.entered, 1);
});

test('outcomeDay：訊號記的隔天其實休市時，改用下一個實際交易日並修正訊號檔', async () => {
  const store = memoryStore();
  const stock = { code: '1111', name: '測試', volume: 5_000_000, changePct: 7, dayTradeEligible: true, disposal: [] };
  // 2026-07-09（四）的隔天 07-10 颱風休市，假日表沒有列
  await store.setJSON(keys.signals('2026-07-09'), { date: '2026-07-09', tradeDate: '2026-07-10', historical: true, market: { state: 'bullish' }, signals: [sig('S1')] });
  await store.setJSON(keys.stocks('2026-07-09'), [stock]);
  await store.setJSON(keys.branches('2026-07-09'), []);
  await store.setJSON(keys.stocks('2026-07-13'), [{ code: '1111', ...next({}) }]);
  await store.setJSON(keys.index, { dates: { '2026-07-09': { tradingDay: true, signals: {} }, '2026-07-10': { tradingDay: false }, '2026-07-13': { tradingDay: true } } });
  const r = await outcomeDay('2026-07-09', { store, config });
  assert.equal(r.tradeDate, '2026-07-13');
  assert.equal(r.count, 1);
  assert.equal((await store.get(keys.signals('2026-07-09'), { type: 'json' })).tradeDate, '2026-07-13');
});

test('nextTradingDate：跳過索引裡標成休市的日子；沒有索引時照交易日曆', async () => {
  const { nextTradingDate } = await import('../../netlify/functions/lib/nextday/score.mjs');
  assert.equal(nextTradingDate('2026-07-09'), '2026-07-10');
  assert.equal(nextTradingDate('2026-07-09', { dates: { '2026-07-10': { tradingDay: false } } }), '2026-07-13');
  assert.equal(nextTradingDate('2026-12-24', { dates: {} }), '2026-12-28'); // 12/25 在假日表
});

test('loadReportDays：精簡快取算出的報表和讀全部結果檔一樣；只重讀新的或重算過的日子', async () => {
  const store = memoryStore();
  const mk = (date, extra = 0) => ({
    date, computedAt: `${date}T10:50:00Z${extra}`,
    outcomes: [
      computeOutcome({ ...sig('S1'), marketState: 'bullish' }, next({}), config.entry, config.outcome),
      computeOutcome({ ...sig('S1'), position: 'none', marketState: 'neutral' }, next({ close: 99 }), config.entry, config.outcome),
      { ...computeOutcome({ ...sig('S1'), strategy: 'NONE', label: '無優勢' }, next({}), config.entry, config.outcome) },
    ],
    control: [computeOutcome({ code: '9', name: 'x', strategy: 'CONTROL', label: '對照組', marketState: 'bullish' }, next({ close: 98 }), config.entry, config.outcome)],
  });
  const full = [mk('2026-12-09'), mk('2026-12-10')];
  for (const d of full) await store.setJSON(keys.outcomes(d.date), d);
  const index = { dates: Object.fromEntries(full.map((d) => [d.date, { tradingDay: true, outcomes: { computedAt: d.computedAt } }])) };
  const opts = { configVersion: 'v', cfg: config.outcome, now: new Date(0) };

  const first = await loadReportDays(store, index);
  assert.equal(first.reread, 2);
  assert.deepEqual(buildReport(first.days, opts), buildReport(full, opts));
  assert.deepEqual(Object.keys(compactOutcome(full[0].control[0])).sort(), ['entered', 'historical', 'label', 'marketState', 'netPct', 'position', 'riskLevel', 'stopped', 'strategy', 'win'].filter((k) => full[0].control[0][k] !== undefined).sort());

  assert.equal((await loadReportDays(store, index)).reread, 0);
  // 重算一天 → 只重讀那一天
  const redo = mk('2026-12-10', 1);
  await store.setJSON(keys.outcomes(redo.date), redo);
  index.dates['2026-12-10'].outcomes.computedAt = redo.computedAt;
  assert.equal((await loadReportDays(store, index)).reread, 1);
});
