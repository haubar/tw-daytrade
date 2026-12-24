import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeTrades, compareWithList, diffWithSystem, explain, parseFills, stockHistory, summarizeDay, systemYuan, totals } from '../../netlify/functions/lib/mytrades.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import { computeOutcome } from '../../netlify/functions/lib/nextday/outcome.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// 虛構資料（不是真實交易）
const TEXT = `成交時間    委託單號    股號    股票名稱    類別    股數    單價    價金    來源別
09:01:00\tB001\t1234\t測試\t現買\t1,000\t100\t100,000
09:30:00    B002    1234    測試    現買    1,000    96    96,000
11:00:00    B003    1234    測試    現賣    2,000    99    198,000

亂七八糟的一行
`;

test('parseFills：tab 與多個空白都能讀、千分位、略過表頭與看不懂的行', () => {
  const { fills, skipped } = parseFills(TEXT);
  assert.equal(fills.length, 3);
  assert.deepEqual(fills[1], { time: '09:30:00', orderNo: 'B002', code: '1234', name: '測試', kind: '現買', side: 'buy', shares: 1000, price: 96, amount: 96000 });
  assert.deepEqual(skipped, ['亂七八糟的一行']);
});

test('summarizeDay：均價、當沖損益、手續費（捨去、最低 20）與當沖稅', () => {
  const [r] = summarizeDay(parseFills(TEXT).fills);
  assert.equal(r.buyAvg, 98);
  assert.equal(r.sellAvg, 99);
  assert.equal(r.gross, 2000);
  // 手續費 196,000×0.1425%=279、198,000×0.1425%=282；當沖稅 198,000×0.15%=297
  assert.deepEqual([r.fees, r.tax, r.net], [561, 297, 1142]);
  assert.equal(r.dayTrade, true);
  assert.deepEqual([r.firstTime, r.lastTime, r.firstBuyPrice, r.minBuyPrice], ['09:01:00', '11:00:00', 100, 96]);
  // 手續費折扣
  const [d] = summarizeDay(parseFills(TEXT).fills, { feeDiscount: 0.28 });
  assert.equal(d.fees, 78 + 79); // 196,000→78.2、198,000→79.0
});

test('summarizeDay：只買沒賣算未平倉，不算損益', () => {
  const [r] = summarizeDay(parseFills('09:01:00\tB1\t1234\t測試\t現買\t1,000\t100\t100,000').fills);
  assert.deepEqual([r.dayTrade, r.openShares, r.net], [false, 1000, null]);
});

const next = { prevClose: 100, open: 100, high: 101, low: 95, close: 99 };

test('compareWithList：清單外用做多規則假設；清單內帶出部位', () => {
  const [row] = summarizeDay(parseFills(TEXT).fills);
  const opts = { next, computeOutcome, entryCfg: nextdayConfig.entry, outcomeCfg: nextdayConfig.outcome };
  const off = compareWithList(row, { signal: null, ...opts });
  assert.equal(off.onList, false);
  assert.equal(off.hypothetical, true);
  assert.equal(off.system.stopped, true); // 最低 95 跌破 97
  assert.equal(off.system.netPct, -3.44);
  const on = compareWithList(row, { signal: { code: '1234', name: '測試', strategy: 'S1', position: 'half', riskLevel: 'medium', label: '偏多觀察' }, ...opts });
  assert.deepEqual([on.onList, on.position, on.hypothetical], [true, 'half', false]);
});

test('diffWithSystem 與 explain：進出場比較、停損以下加碼、持有時間', () => {
  const [row] = summarizeDay(parseFills(TEXT).fills);
  const d = diffWithSystem(row, next, 3);
  assert.equal(Math.round(d.entryVsOpenPct * 100) / 100, -2);
  assert.equal(d.stopLine, 97);
  assert.equal(d.addedBelowStop, true);
  assert.equal(d.holdMinutes, 119);
  const r = { ...row, date: '2026-01-02', signalDate: '2026-01-01', next, diff: d, compare: compareWithList(row, { signal: null, next, computeOutcome, entryCfg: nextdayConfig.entry, outcomeCfg: nextdayConfig.outcome }) };
  const text = explain(r).join('\n');
  assert.match(text, /清單外/);
  assert.match(text, /停損價（97）以下還加碼/);
  assert.match(text, /比開盤價低 2\.00%/);
  // 系統規則換成同樣金額：−3.44% × 98 × 2000
  assert.equal(Math.round(systemYuan(r)), -6742);
  assert.equal(diffWithSystem({ ...row, dayTrade: false }, next), null);
});

test('totals：清單內外分開、未平倉不算', () => {
  const t = totals([
    { net: 100, compare: { onList: true } },
    { net: -50, compare: { onList: false } },
    { net: null, compare: { onList: false } },
  ]);
  assert.deepEqual([t.all.count, t.all.net, t.onList.count, t.offList.net, t.all.winRate], [2, 50, 1, -50, 50]);
});

test('stockHistory：上清單次數、進場、平均，最新的在前', () => {
  const days = [
    { date: '2026-01-02', tradeDate: '2026-01-05', outcomes: [{ code: '1234', strategy: 'S1', position: 'half', entered: true, netPct: 1 }] },
    { date: '2026-01-05', tradeDate: '2026-01-06', outcomes: [{ code: '1234', strategy: 'S1', position: 'none', entered: false, netPct: null, skipReason: '開盤不在進場區間' }] },
    { date: '2026-01-06', tradeDate: '2026-01-07', outcomes: [{ code: '1234', strategy: 'S1', position: 'full', entered: true, netPct: -3 }, { code: '9999', entered: true, netPct: 5 }] },
  ];
  const h = stockHistory('1234', days);
  assert.deepEqual([h.listed, h.entered, h.wins, h.avgNetPct], [3, 2, 1, -1]);
  assert.equal(h.recent[0].date, '2026-01-06');
  assert.deepEqual(stockHistory('0000', days).avgNetPct, null);
});

test('analyzeTrades：找前一晚清單、比對系統規則、附後續參考；不寫入任何資料', async () => {
  const store = memoryStore();
  await store.setJSON(keys.index, { dates: {
    '2026-01-05': { tradingDay: true, signals: {}, outcomes: {} },
    '2026-01-06': { tradingDay: true, signals: {} },
    '2026-01-07': { tradingDay: true },
  } });
  await store.setJSON(keys.signals('2026-01-05'), { date: '2026-01-05', tradeDate: '2026-01-06', signals: [{ code: '1234', name: '測試', strategy: 'S1', position: 'half', riskLevel: 'medium', label: '偏多觀察' }] });
  await store.setJSON(keys.signals('2026-01-06'), { date: '2026-01-06', tradeDate: '2026-01-07', signals: [{ code: '1234', name: '測試', strategy: 'S1', position: 'full', riskLevel: 'low', label: '偏多觀察' }] });
  await store.setJSON(keys.stocks('2026-01-05'), [{ code: '1234', close: 100 }]);
  await store.setJSON(keys.stocks('2026-01-06'), [{ code: '1234', open: 100, high: 101, low: 95, close: 99 }]);
  await store.setJSON(keys.outcomes('2026-01-05'), { date: '2026-01-05', tradeDate: '2026-01-06', outcomes: [{ code: '1234', strategy: 'S1', position: 'half', entered: true, netPct: -3.44, stopped: true }] });
  const before = JSON.stringify([...(store.data)]);
  const r = await analyzeTrades({ date: '2026-01-06', text: TEXT, feeDiscount: 0.28 }, { store, config: nextdayConfig, computeOutcome, keys });
  assert.equal(r.signalDate, '2026-01-05');
  assert.equal(r.listFound, true);
  assert.equal(r.cost.feeDiscount, 0.28);
  const [row] = r.rows;
  assert.deepEqual([row.compare.onList, row.compare.position, row.compare.system.netPct], [true, 'half', -3.44]);
  // 前一晚的預測：清單上的訊號；隔天的預測：交易當天的清單
  assert.deepEqual([row.prediction.onList, row.prediction.computed], [true, false]);
  assert.equal(row.predictionOutcome.entered, true);
  assert.deepEqual([row.nextPrediction.onList, row.nextPrediction.signal.position], [true, 'full']);
  assert.equal(row.history.listed, 1);
  assert.deepEqual(row.fills.map((f) => f.side), ['buy', 'buy', 'sell']);
  assert.ok(row.explain.length > 3);
  assert.equal(JSON.stringify([...(store.data)]), before);
  // 貼了看不懂的東西
  const bad = await analyzeTrades({ date: '2026-01-06', text: 'hello' }, { store, config: nextdayConfig, computeOutcome, keys });
  assert.match(bad.error, /讀不到任何成交/);
  // 折扣不合理就用牌告價
  const r2 = await analyzeTrades({ date: '2026-01-06', text: TEXT, feeDiscount: 5 }, { store, config: nextdayConfig, computeOutcome, keys });
  assert.equal(r2.cost.feeDiscount, 1);
});

test('positionReason：部位建議的原因跟 positionOf 一致', async () => {
  const { positionReason } = await import('../../netlify/functions/lib/mytrades.mjs');
  const sig = (o) => ({ strategy: 'S1', entry: { side: 'long' }, riskLevel: 'low', factors: { risk: [{ value: 'bullish' }] }, ...o });
  assert.match(positionReason(sig({ riskLevel: 'medium', factors: { risk: [{ value: 'bearish' }] } })), /大盤偏空/);
  assert.match(positionReason(sig({ riskLevel: 'high' })), /風險高/);
  assert.match(positionReason(sig({ riskLevel: 'medium' })), /風險中等/);
  assert.equal(positionReason(sig()), '');
  assert.equal(positionReason(sig({ strategy: 'NONE' })), '');
});

test('buildCompare：前一晚 vs 隔天的比較表與隔天能不能做', async () => {
  const { buildCompare, verdictOf } = await import('../../src/nextday/lib/compare.js');
  const sig = (o) => ({ strategy: 'S1', label: '偏多觀察', position: 'half', close: 100, changePct: 7, support: 60, pressure: 30, risk: 40, riskLevel: 'medium', branches: [], entry: { side: 'long', openRangePct: [-1, 3], stopLoss: '虧 3% 停損' }, ...o });
  const pred = (date, tradeDate, s, o) => ({ available: true, date, tradeDate, onList: false, computed: true, signal: s, positionReason: '', pool: { checks: [{ pass: true }, { pass: true }, { label: '當天漲幅 ≥ 6%', pass: false, detail: '+1%' }] }, excluded: null, ...o });
  const row = {
    dayTrade: true, buyCount: 1, buyAvg: 100, sellAvg: 101, net: 500, diff: { addedBelowStop: true },
    next: { open: 100, close: 98 },
    predictionOutcome: { entered: true, stopped: true, netPct: -3.44 },
    prediction: pred('2026-01-05', '2026-01-06', sig()),
    nextPrediction: pred('2026-01-06', '2026-01-07', sig({ strategy: 'NONE', label: '無優勢', position: 'none', entry: null, support: 10, branches: [{ branchName: '甲', netLots: 300 }] })),
    history: { listed: 2, entered: 1, wins: 0, avgNetPct: -2 },
  };
  const c = buildCompare(row, { todayListReady: false });
  assert.equal(c.verdict.tone, 'stop');
  assert.deepEqual(c.cols, ['前一晚 01/05→01/06', '隔天 01/06→01/07']);
  const by = Object.fromEntries(c.rows.map((x) => [x.label, x]));
  assert.equal(by['承接力'].change, '變差 ↓50.0');
  assert.equal(by['判斷'].change, '改變');
  assert.match(by['結果'].prev, /方向錯.*停損 −3.44%/);
  assert.match(by['候選池'].prev, /沒上：漲幅不到 3%（\+1%）/);
  assert.equal(by['開盤進場區間'].next, '—（不操作）');
  assert.ok(c.notes.some((n) => /停損價以下加碼/.test(n)));
  assert.ok(c.notes.some((n) => /甲/.test(n)));
  assert.ok(c.notes.some((n) => /還沒算出來/.test(n)));
  assert.equal(verdictOf(pred('d', 't', sig({ position: 'full', close: 100 }))).title, '隔天可以做多・全倉');
  assert.equal(verdictOf(null).tone, 'unknown');
});
