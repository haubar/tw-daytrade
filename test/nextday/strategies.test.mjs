// M2 策略：純函式與計分流程（合成資料，不連網路）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLimitUp, limitUpPrice, linear, tickSize, totalScore } from '../../netlify/functions/lib/nextday/strategies/util.mjs';
import { marketState } from '../../netlify/functions/lib/nextday/strategies/market.mjs';
import { computeReplayRates } from '../../netlify/functions/lib/nextday/strategies/replay.mjs';
import { scorePressure, scoreRisk, scoreSupport } from '../../netlify/functions/lib/nextday/strategies/scoring.mjs';
import { buildSignal, labelOf, positionOf, selectPool, sortSignals } from '../../netlify/functions/lib/nextday/strategies/signals.mjs';
import { scoreDay } from '../../netlify/functions/lib/nextday/score.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import config from '../../config/nextday.json' with { type: 'json' };
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPLAY = { ...config.pressure.replay, minSamples: 2 };

test('升降單位與漲停價', () => {
  assert.equal(tickSize(9.99), 0.01);
  assert.equal(tickSize(50), 0.1);
  assert.equal(tickSize(999), 1);
  assert.equal(limitUpPrice(64.6), 71); // 71.06 → 級距 0.1 → 71.0
  assert.equal(limitUpPrice(109), 119.5); // 119.9 → 級距 0.5 → 119.5
  assert.equal(limitUpPrice(45.5), 50); // 50.05 → 級距 0.1 → 50.0
  assert.equal(limitUpPrice(9.5), 10.45); // 10.45 → 級距 0.05
  assert.equal(isLimitUp({ prevClose: 64.6, close: 71 }), true);
  assert.equal(isLimitUp({ prevClose: 64.6, close: 70.9 }), false);
});

test('linear 與 totalScore：缺值不計，依有資料的滿分換算', () => {
  assert.equal(linear(10, 0, 20, 30), 15);
  assert.equal(linear(-5, 0, 20, 30), 0);
  assert.equal(linear(50, 0, 20, 30), 30);
  assert.equal(linear(2e8, 3e8, 1e8, 10), 5); // 反向
  assert.equal(linear(null, 0, 1, 1), null);
  const t = totalScore([{ score: 20, max: 40, missing: false }, { score: null, max: 60, missing: true }]);
  assert.deepEqual(t, { score: 50, partial: true });
});

test('大盤濾網：偏空、中性（含資料不足）、偏多', () => {
  const cfg = config.marketFilter;
  assert.equal(marketState({ taiexChangePct: -2, advancerRatio: 50, taiexClose: 100, taiexMa20: 90 }, cfg).state, 'bearish');
  assert.equal(marketState({ taiexChangePct: 0.5, advancerRatio: 20, taiexClose: 100, taiexMa20: 90 }, cfg).state, 'bearish');
  assert.equal(marketState({ taiexChangePct: 0.5, advancerRatio: 50, taiexClose: 80, taiexMa20: 90 }, cfg).state, 'neutral');
  const nd = marketState({ taiexChangePct: 0.5, advancerRatio: 50, taiexClose: 80, taiexMa20: null }, cfg);
  assert.equal(nd.state, 'neutral');
  assert.ok(nd.flags.includes('資料不足'));
  assert.equal(marketState({ taiexChangePct: 0.5, advancerRatio: 50, taiexClose: 100, taiexMa20: 90, taiexVsMa20Pct: 11 }, cfg).state, 'bullish');
});

const row = (date, branchId, code, side, netLots, netAmtK = null, changePct = 7) => ({ date, branchId, branchName: `分點${branchId}`, code, name: code, side, netLots, netAmtK, changePct });

test('回吐率：只用大漲大買的普通股、隔天不在榜記缺值、取平均、不使用未來資料', () => {
  const days = [
    { date: '2026-12-01', rows: [row('2026-12-01', 'A', '1111', 'buy', 1000), row('2026-12-01', 'A', '2222', 'buy', 1000), row('2026-12-01', 'A', '0050', 'buy', 5000), row('2026-12-01', 'A', '3333', 'buy', 1000)] },
    { date: '2026-12-02', rows: [row('2026-12-02', 'A', '1111', 'sell', -800), row('2026-12-02', 'A', '2222', 'buy', 600), row('2026-12-02', 'A', '0050', 'buy', 100), row('2026-12-02', 'A', '4444', 'buy', 900, null, 2)] },
    { date: '2026-12-03', rows: [row('2026-12-03', 'A', '2222', 'sell', -1000)] },
  ];
  const r = computeReplayRates(days, '2026-12-02', REPLAY).get('A');
  // 12-01 樣本：1111 回吐 0.8、2222 加碼 → 0、3333 隔天不在榜 → 缺值；0050 不是普通股不計
  // 12-02 的 4444 漲幅只有 2%，不是樣本
  assert.equal(r.samples, 2);
  assert.equal(r.missing, 1);
  assert.equal(r.rate, 0.4);
  assert.deepEqual(r.flags, []);
  // asOfDate = 12-02 時，12-03 的資料不能被使用
  const rFuture = computeReplayRates(days, '2026-12-03', REPLAY).get('A');
  assert.equal(rFuture.samples, 3);
  assert.equal(Math.round(rFuture.rate * 100) / 100, 0.6); // (0.8 + 0 + 1) ÷ 3
  assert.notDeepEqual(rFuture, r);
});

test('回吐率：沒有張數時用金額；樣本不足以預設值計', () => {
  const days = [
    { date: '2026-12-01', rows: [row('2026-12-01', 'B', '1111', 'buy', null, 50000)] },
    { date: '2026-12-02', rows: [row('2026-12-02', 'B', '1111', 'sell', null, -25000)] },
  ];
  const r = computeReplayRates(days, '2026-12-02', { ...REPLAY, minSamples: 20 }).get('B');
  assert.equal(r.median, 0.5);
  assert.equal(r.samples, 1);
  assert.equal(r.rate, REPLAY.defaultRate);
  assert.deepEqual(r.flags, ['樣本不足']);
});

const baseStock = {
  date: '2026-12-10', code: '1111', name: '測試', market: 'TWSE', industry: '半導體', open: 100, high: 110, low: 99, close: 110, prevClose: 100,
  changePct: 10, volume: 10_000_000, value: 1_000_000_000, foreignNet: 300_000, trustNet: 600_000, dealerSelfNet: 0, dealerHedgeNet: 0,
  marginBal: 1100, marginPrevBal: 1000, shortBal: 100, shortPrevBal: 100, disposal: [], dayTradeEligible: true, dayTradeShares: 3_000_000,
  suspendShortFirst: false, attention: false, mainForceRank: null,
};

test('倒貨壓力：因子與分數', () => {
  const rows = [
    { branchId: 'A', branchName: '甲', code: '1111', side: 'buy', netLots: 1500, netAmtK: 160000 },
    { branchId: 'B', branchName: '乙', code: '1111', side: 'buy', netLots: 500, netAmtK: 54000 },
  ];
  const rates = new Map([['A', { rate: 0.8, samples: 30, flags: [] }], ['B', { rate: 0.4, samples: 30, flags: [] }]]);
  const p = scorePressure({ stock: baseStock, branchRows: rows, replayRates: rates }, config.pressure);
  const f = Object.fromEntries(p.factors.map((x) => [x.key, x]));
  assert.equal(f.branchNetRatio.score, 30); // 2000 / 10000 張 = 20% → 滿分
  assert.equal(f.branchCount.score, 14);
  assert.equal(f.closeStrength.score, 15); // 漲停
  assert.equal(f.marginIncrease.score, 10); // +10%
  assert.ok(Math.abs(f.replay.value - (0.8 * 160000 + 0.4 * 54000) / 214000) < 1e-9);
  assert.deepEqual(p.flags, []);
});

test('承接力：投信、外資依占成交量線性；主力排行無資料不觸發資料不足', () => {
  const s = scoreSupport({ stock: baseStock, concentration5dPct: 3, marketState: 'bullish' }, config.support);
  const f = Object.fromEntries(s.factors.map((x) => [x.key, x]));
  assert.equal(f.trust.score, 35); // 600 張 / 10000 = 6% → 滿分
  assert.equal(f.foreign.score, 15); // 3% → 25 × 0.6
  assert.equal(f.mainForceRank.missing, true);
  assert.deepEqual(s.flags, []);
  assert.equal(s.score, Math.round(((35 + 15 + 20 + 10) / 90) * 1000) / 10);
});

test('當沖風險：方向專屬因子、等級', () => {
  const hist = [
    { ...baseStock, date: '2026-12-08', changePct: 9.9, high: 100, low: 91, prevClose: 91, close: 100 },
    { ...baseStock, date: '2026-12-09', changePct: 0, high: 101, low: 99, prevClose: 100, close: 100 },
    baseStock,
  ];
  const long = scoreRisk({ history: hist, side: 'long', marketState: 'bearish' }, config.risk);
  assert.ok(long.factors.some((f) => f.key === 'marketBearish'));
  assert.ok(!long.factors.some((f) => f.key === 'shortSqueeze'));
  const short = scoreRisk({ history: hist, side: 'short', marketState: 'bearish' }, config.risk);
  assert.ok(short.factors.some((f) => f.key === 'shortSqueeze'));
  assert.ok(!short.factors.some((f) => f.key === 'marketBearish'));
  const dt = long.factors.find((f) => f.key === 'dayTradeRatio');
  assert.equal(dt.score, 15); // 30% / 50% × 25
  assert.ok(['low', 'medium', 'high'].includes(long.level));
});

test('候選池：T+1 處置、不在當沖名單、千金股要排除', () => {
  const stocks = [
    baseStock,
    { ...baseStock, code: '2222', disposal: [{ from: '2026-12-11', to: '2026-12-17' }] },
    { ...baseStock, code: '3333', dayTradeEligible: false },
    { ...baseStock, code: '4444', changePct: 2.9 },
    { ...baseStock, code: '7777', changePct: 3 },
    { ...baseStock, code: '5555', dayTradeEligible: null },
    { ...baseStock, code: '6666', close: 1000 },
  ];
  const branches = ['1111', '2222', '3333', '4444', '5555', '6666', '7777', '0050'].map((code) => ({ branchId: 'A', code, side: 'buy', netLots: 600, netAmtK: null }));
  const { pool, excluded } = selectPool({ stocks, branches, tradeDate: '2026-12-11' }, config.pool);
  // 漲 3%～6% 只看放空（2026-12-25 起）；不到 3% 不進池
  assert.deepEqual(pool.map((p) => p.stock.code).sort(), ['1111', '5555', '7777']);
  assert.deepEqual(pool.find((p) => p.stock.code === '5555').flags, ['當沖資格未知']);
  assert.deepEqual([pool.find((p) => p.stock.code === '7777').shortOnly, pool.find((p) => p.stock.code === '1111').shortOnly], [true, false]);
  assert.deepEqual(pool.find((p) => p.stock.code === '7777').flags, ['只看放空']);
  assert.deepEqual(excluded.map((e) => e.code).sort(), ['2222', '3333', '6666']);
  assert.match(excluded.find((e) => e.code === '6666').reason, /千金股/);
});

test('標籤與部位', () => {
  const L = config.labels;
  assert.equal(labelOf(80, 30, L), '倒貨風險高');
  assert.equal(labelOf(80, 60, L), '多空拉鋸');
  assert.equal(labelOf(40, 60, L), '偏多觀察');
  assert.equal(labelOf(40, 30, L), '無優勢');
  // 放空門檻 50（2026-12-25 起）：50–69 且承接低 → 倒貨風險高；承接高仍是偏多觀察（S1 不受影響）
  assert.equal(labelOf(50, 30, L), '倒貨風險高');
  assert.equal(labelOf(62, 60, L), '偏多觀察');
  assert.equal(labelOf(49.9, 30, L), '無優勢');
  assert.equal(positionOf({ side: 'long', marketState: 'bullish', riskLevel: 'low' }), 'full');
  assert.equal(positionOf({ side: 'long', marketState: 'neutral', riskLevel: 'low' }), 'half');
  assert.equal(positionOf({ side: 'long', marketState: 'bearish', riskLevel: 'low' }), 'none');
  assert.equal(positionOf({ side: 'short', marketState: 'bearish', riskLevel: 'low' }), 'full');
  assert.equal(positionOf({ side: 'short', marketState: 'bullish', riskLevel: 'medium' }), 'half');
  assert.equal(positionOf({ side: 'long', marketState: 'bullish', riskLevel: 'high' }), 'none');
});

test('S2 硬性排除：暫停先賣後買', () => {
  const rows = [{ branchId: 'A', branchName: '甲', code: '1111', side: 'buy', netLots: 3000, netAmtK: 330000 }];
  const rates = new Map([['A', { rate: 1, samples: 30, flags: [] }]]);
  const stock = { ...baseStock, trustNet: -500_000, foreignNet: -500_000, suspendShortFirst: true };
  const sig = buildSignal({ stock, history: [stock], branchRows: rows, replayRates: rates, concentration5dPct: -5, market: { state: 'bearish' } }, config);
  assert.equal(sig.label, '倒貨風險高');
  assert.equal(sig.strategy, 'NONE');
  assert.equal(sig.entry, null);
  assert.equal(sig.position, 'none');
  assert.ok(sig.flags.includes('暫停先賣後買'));
});

test('排序：高風險排最後', () => {
  const s = sortSignals([
    { code: 'a', strategy: 'S1', support: 90, risk: 80, riskLevel: 'high' },
    { code: 'b', strategy: 'S1', support: 60, risk: 10, riskLevel: 'low' },
    { code: 'c', strategy: 'S1', support: 70, risk: 10, riskLevel: 'low' },
  ]);
  assert.deepEqual(s.map((x) => x.code), ['c', 'b', 'a']);
});

async function seedDay(store, date, { stocks, branches, market }) {
  await store.setJSON(keys.stocks(date), stocks);
  await store.setJSON(keys.branches(date), branches);
  await store.setJSON(keys.market(date), market);
}

async function seededStore() {
  const store = memoryStore();
  const market = { taiexClose: 100, taiexChangePct: 0.5, taiexMa20: 95, taiexVsMa20Pct: 5.26, advancerRatio: 55 };
  const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
  const index = { dates: {} };
  for (const d of dates) {
    await seedDay(store, d, {
      stocks: [{ ...baseStock, date: d }],
      branches: [{ date: d, branchId: 'A', branchName: '甲', code: '1111', side: 'buy', netLots: 1200, netAmtK: 130000 }],
      market,
    });
    index.dates[d] = { tradingDay: true, complete: true, missing: [] };
  }
  await store.setJSON(keys.index, index);
  return store;
}

// 真實富邦 zco 樣本（2344，最後更新日 2026/12/11，合計買超 9,191、賣超 8,418 張）
const zcoFetch = async () => new Response(readFileSync(fileURLToPath(new URL('./fixtures/zco_2344_20261211.big5.html', import.meta.url))));

test('scoreDay：同輸入同結果、寫入索引、initial 不重寫、fill 不改舊訊號', async () => {
  const cfg = { ...config, score: { ...config.score, zcoPauseMs: 0 } };
  const D = '2026-12-11';
  const now = new Date('2026-12-11T10:45:00Z');
  const a = await seededStore();
  const b = await seededStore();
  await scoreDay(D, { store: a, config: cfg, fetchImpl: zcoFetch, now });
  await scoreDay(D, { store: b, config: cfg, fetchImpl: zcoFetch, now });
  const da = await a.get(keys.signals(D), { type: 'json' });
  const db = await b.get(keys.signals(D), { type: 'json' });
  assert.deepEqual(da, db);
  assert.equal(da.tradeDate, '2026-12-14'); // 12/12、12/13 是週末
  assert.equal(da.signals.length, 1);
  assert.equal(da.signals[0].factors.support.find((f) => f.key === 'concentration5d').score, 20);
  const idx = await a.get(keys.index, { type: 'json' });
  assert.equal(idx.dates[D].signals.count, 1);

  const again = await scoreDay(D, { store: a, config: cfg, fetchImpl: zcoFetch, now: new Date('2026-12-11T11:00:00Z') });
  assert.equal(again.skipped, '已有訊號，不重寫');

  const fill = await scoreDay(D, { store: a, config: cfg, fetchImpl: zcoFetch, mode: 'fill', now: new Date('2026-12-11T14:45:00Z') });
  assert.equal(fill.added, 0);
  const after = await a.get(keys.signals(D), { type: 'json' });
  assert.deepEqual(after.signals, da.signals);
  assert.equal(after.computedAt, da.computedAt);
});

test('scoreDay：不讀訊號日之後的資料', async () => {
  const store = await seededStore();
  const reads = [];
  const spy = { ...store, get: async (k, o) => (reads.push(k), store.get(k, o)), setJSON: store.setJSON, set: store.set };
  await scoreDay('2026-12-08', { store: spy, config: { ...config, score: { zcoPauseMs: 0 } }, fetchImpl: zcoFetch, now: new Date() });
  const dayKeys = reads.filter((k) => k.startsWith('day/')).map((k) => k.slice(4, 14));
  assert.ok(dayKeys.length > 0);
  assert.ok(dayKeys.every((d) => d <= '2026-12-08'), dayKeys.join(','));
});

test('scoreDay fill：只重算「資料不足」的訊號並標「更新」，資料齊全的不動', async () => {
  const cfg = { ...config, score: { ...config.score, zcoPauseMs: 0 } };
  const D = '2026-12-11';
  const store = await seededStore();
  // 18:45：富邦集中度抓不到 → 承接力缺一項 → 資料不足
  const failing = async () => { throw new Error('timeout'); };
  await scoreDay(D, { store, config: cfg, fetchImpl: failing, now: new Date('2026-12-11T10:45:00Z') });
  const first = await store.get(keys.signals(D), { type: 'json' });
  assert.ok(first.signals[0].flags.includes('資料不足'));
  // 20:45：抓得到了 → 重算
  const r = await scoreDay(D, { store, config: cfg, fetchImpl: zcoFetch, mode: 'fill', now: new Date('2026-12-11T12:45:00Z') });
  assert.deepEqual([r.updated, r.added], [1, 0]);
  const after = await store.get(keys.signals(D), { type: 'json' });
  const s = after.signals[0];
  assert.ok(s.flags.includes('更新'));
  assert.ok(!s.flags.includes('資料不足'));
  assert.equal(s.updatedAt, '2026-12-11T12:45:00.000Z');
  assert.equal(s.factors.support.find((f) => f.key === 'concentration5d').score, 20);
  assert.equal(after.computedAt, first.computedAt);
  // 22:45：已齊全 → 不再動
  const again = await scoreDay(D, { store, config: cfg, fetchImpl: zcoFetch, mode: 'fill', now: new Date('2026-12-11T14:45:00Z') });
  assert.deepEqual([again.updated, again.added], [0, 0]);
  assert.deepEqual((await store.get(keys.signals(D), { type: 'json' })).signals, after.signals);
});

test('只看放空（漲 3%～6%）：判斷偏多也不列做多', () => {
  const stock = { ...baseStock, changePct: 4, trustNet: 500_000, foreignNet: 500_000 };
  const sig = buildSignal({ stock, history: [stock], branchRows: [], replayRates: new Map(), concentration5dPct: 10, market: { state: 'bullish' }, shortOnly: true, poolFlags: ['只看放空'] }, config);
  assert.notEqual(sig.strategy, 'S1');
  assert.ok(sig.flags.includes('只看放空'));
});

test('scoreDay fill：計分時缺的來源後來補齊 → 整天全部重算，原有訊號標「更新」', async () => {
  const cfg = { ...config, score: { ...config.score, zcoPauseMs: 0 } };
  const D = '2026-12-11';
  const store = await seededStore();
  await scoreDay(D, { store, config: cfg, fetchImpl: zcoFetch, now: new Date('2026-12-11T10:45:00Z') });
  const first = await store.get(keys.signals(D), { type: 'json' });
  assert.ok(first.signals.length > 0);
  // 模擬：18:45 計分時缺分點（訊號都沒標資料不足），之後收集補齊
  first.dataQuality.missingSources = ['branch-9200-9268'];
  await store.setJSON(keys.signals(D), first);
  const r = await scoreDay(D, { store, config: cfg, fetchImpl: zcoFetch, mode: 'fill', now: new Date('2026-12-11T15:45:00Z') });
  assert.equal(r.updated, first.signals.length);
  const after = await store.get(keys.signals(D), { type: 'json' });
  assert.ok(after.signals.every((s) => s.flags.includes('更新')));
  assert.deepEqual(after.dataQuality.missingSources, []);
  // 再跑一次：已沒有缺的來源 → 不動
  const again = await scoreDay(D, { store, config: cfg, fetchImpl: zcoFetch, mode: 'fill', now: new Date('2026-12-11T15:50:00Z') });
  assert.deepEqual([again.updated, again.added], [0, 0]);
});
