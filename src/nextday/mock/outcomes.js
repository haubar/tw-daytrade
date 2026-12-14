// src/nextday/mock/outcomes.js
// M3 範例資料：OutcomeDay、Report、BranchStat。格式照 SIGNAL_SCHEMA「M3：結果與報表」；數字是虛構的。
// 涵蓋：賺、賠、停損、沒進場、NONE、對照組、樣本足夠與不足、缺少即時範圍。

import { MOCK_DAYS } from './index.js';

const COST = 0.435;
const r2 = (v) => Math.round(v * 100) / 100;

function outcome(sig, { open, high, low, close, entered = true, skipReason = null, historical = true, strategy }) {
  const side = (strategy ?? sig.strategy) === 'S2' ? 'short' : 'long';
  const prevClose = sig.close;
  const base = {
    code: sig.code,
    name: sig.name,
    strategy: strategy ?? sig.strategy,
    label: sig.label,
    riskLevel: sig.riskLevel,
    position: sig.position,
    marketState: 'neutral',
    historical,
    side,
    prevClose,
    open,
    high,
    low,
    close,
    gapPct: r2(((open - prevClose) / prevClose) * 100),
    toHighPct: r2(((high - open) / open) * 100),
    toLowPct: r2(((low - open) / open) * 100),
    o2cPct: r2(((close - open) / open) * 100),
    entered,
    skipReason: entered ? null : skipReason,
    stopped: null,
    exitPrice: null,
    grossPct: null,
    netPct: null,
    win: null,
    flags: ['近似'],
  };
  if (!entered) return base;
  const stopPrice = side === 'long' ? open * 0.97 : open * 1.03;
  const stopped = side === 'long' ? low <= stopPrice : high >= stopPrice;
  const exitPrice = stopped ? r2(stopPrice) : close;
  const grossPct = r2(side === 'long' ? ((exitPrice - open) / open) * 100 : ((open - exitPrice) / open) * 100);
  const netPct = r2(grossPct - COST);
  return { ...base, stopped, exitPrice, grossPct, netPct, win: netPct > 0 };
}

const byCode = (date) => Object.fromEntries(MOCK_DAYS[date].signals.map((s) => [s.code, s]));

function outcomes1210() {
  const s = byCode('2026-12-10');
  const control = {
    code: '2603', name: '長榮', close: 210, strategy: 'CONTROL', label: '對照組', riskLevel: 'medium', position: 'half',
  };
  return {
    date: '2026-12-10',
    tradeDate: '2026-12-11',
    computedAt: '2026-12-11T10:50:00.000Z',
    costPct: COST,
    approx: true,
    outcomes: [
      outcome(s['2618'], { open: 38.9, high: 39.8, low: 38.6, close: 39.6 }),
      outcome(s['1802'], { open: 71.5, high: 72.0, low: 68.9, close: 69.4 }),
      outcome(s['3481'], { open: 25.1, high: 25.3, low: 24.1, close: 24.4 }),
      outcome(s['6182'], { open: 44.8, high: 45.3, low: 41.0, close: 41.6, entered: false, skipReason: '開盤超過 +6%' }),
      outcome(s['2344'], { open: 53.0, high: 54.1, low: 51.8, close: 52.0, entered: false, skipReason: '非 S1／S2' }),
      outcome(s['8046'], { open: 317, high: 322, low: 312, close: 315, entered: false, skipReason: '非 S1／S2' }),
    ],
    control: [outcome(control, { open: 212, high: 216, low: 209, close: 214 })],
  };
}

export const MOCK_OUTCOMES = { '2026-12-10': outcomes1210() };

const row = (key, segment, count, entered, wins, stopped, avgNetPct, maxLossPct, sample) => ({
  key, segment, count, entered, wins, stopped,
  winRate: entered ? r2((wins / entered) * 100) : null,
  avgNetPct: entered ? avgNetPct : null,
  maxLossPct: entered ? maxLossPct : null,
  sumNetPct: entered ? r2(avgNetPct * entered) : null,
  sample,
});

const trendRow = (id, name, direction, count, [n5, a5, m5], [n10, a10, m10], [n20, a20, m20]) => ({
  key: `${id}:${direction}`, id, name, direction, count,
  r5: { n: n5, avg: a5, median: m5 }, r10: { n: n10, avg: a10, median: m10 }, r20: { n: n20, avg: a20, median: m20 },
});

// 目前只有歷史重建的資料（沒有 live 列），用來測「沒有資料的範圍省略」。
export const MOCK_REPORT = {
  generatedAt: '2026-12-11T10:55:00.000Z',
  configVersion: '2026-12-14.6',
  costPct: COST,
  days: 28,
  from: '2026-11-03',
  to: '2026-12-10',
  groups: {
    strategy: [
      row('S1', 'all', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('S1', 'historical', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('S2', 'all', 14, 6, 4, 1, 0.58, -3.44, '不足'),
      row('S2', 'historical', 14, 6, 4, 1, 0.58, -3.44, '不足'),
      row('NONE', 'all', 37, 0, 0, 0, null, null, '不足'),
      row('NONE', 'historical', 37, 0, 0, 0, null, null, '不足'),
    ],
    marketState: [
      row('bullish', 'all', 30, 22, 12, 3, 0.41, -3.44, '不足'),
      row('neutral', 'all', 28, 19, 8, 4, -0.35, -3.44, '不足'),
      row('bearish', 'all', 18, 6, 3, 3, -0.9, -3.44, '不足'),
      row('bullish', 'historical', 30, 22, 12, 3, 0.41, -3.44, '不足'),
      row('neutral', 'historical', 28, 19, 8, 4, -0.35, -3.44, '不足'),
      row('bearish', 'historical', 18, 6, 3, 3, -0.9, -3.44, '不足'),
    ],
    riskLevel: [
      row('low', 'all', 25, 18, 11, 2, 0.62, -3.44, '不足'),
      row('medium', 'all', 33, 22, 10, 5, -0.2, -3.44, '不足'),
      row('high', 'all', 18, 7, 2, 3, -1.45, -3.44, '不足'),
      row('low', 'historical', 25, 18, 11, 2, 0.62, -3.44, '不足'),
      row('medium', 'historical', 33, 22, 10, 5, -0.2, -3.44, '不足'),
      row('high', 'historical', 18, 7, 2, 3, -1.45, -3.44, '不足'),
    ],
    label: [
      row('偏多觀察', 'all', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('倒貨風險高', 'all', 14, 6, 4, 1, 0.58, -3.44, '不足'),
      row('多空拉鋸', 'all', 21, 0, 0, 0, null, null, '不足'),
      row('無優勢', 'all', 16, 0, 0, 0, null, null, '不足'),
      row('偏多觀察', 'historical', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('倒貨風險高', 'historical', 14, 6, 4, 1, 0.58, -3.44, '不足'),
    ],
    control: [
      row('CONTROL', 'all', 168, 121, 55, 24, -0.31, -3.44, null),
      row('CONTROL', 'historical', 168, 121, 55, 24, -0.31, -3.44, null),
      row('S1', 'all', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('S1', 'historical', 62, 41, 19, 9, -0.12, -3.44, '不足'),
      row('S1_ACTIONABLE', 'all', 48, 33, 17, 6, 0.08, -3.44, '不足'),
      row('S1_ACTIONABLE', 'historical', 48, 33, 17, 6, 0.08, -3.44, '不足'),
    ],
    position: [
      row('full', 'all', 22, 16, 9, 2, 0.35, -3.44, '不足'),
      row('half', 'all', 30, 21, 10, 5, -0.18, -3.44, '不足'),
      row('none', 'all', 24, 10, 4, 3, -0.95, -3.44, '不足'),
      row('full', 'historical', 22, 16, 9, 2, 0.35, -3.44, '不足'),
      row('half', 'historical', 30, 21, 10, 5, -0.18, -3.44, '不足'),
      row('none', 'historical', 24, 10, 4, 3, -0.95, -3.44, '不足'),
    ],
  },
  // M4：5／10／20 日後報酬（收盤對收盤、未扣成本）；n=0 表示尚未到期
  trend: [
    trendRow('S3', '投信認養', 'bullish', 12, [10, 1.2, 0.8], [6, 2.1, 1.5], [0, null, null]),
    trendRow('S3', '投信認養', 'weakening', 4, [3, -0.9, -1.1], [1, -2.4, -2.4], [0, null, null]),
    trendRow('S4', '籌碼集中', 'bullish', 7, [5, 0.4, 0.2], [0, null, null], [0, null, null]),
    trendRow('S5a', '軋空', 'bullish', 2, [0, null, null], [0, null, null], [0, null, null]),
  ],
  recent: outcomes1210().outcomes.map((o) => ({ ...o, date: '2026-12-10' })),
};

export const MOCK_BRANCHSTATS = [
  { branchId: '9268', brokerId: '9200', name: '凱基-台北', enabled: true, asOf: '2026-12-11', rate: 0.42, mean: 0.42, median: 0.42, samples: 120, missing: 8, supplemented: 300, flags: [] },
  { branchId: '8440', brokerId: '8440', name: '摩根大通', enabled: true, asOf: '2026-12-11', rate: 0.31, mean: 0.31, median: 0.29, samples: 86, missing: 3, supplemented: 120, flags: [] },
  { branchId: '1440', brokerId: '1440', name: '美林', enabled: true, asOf: '2026-12-11', rate: 0.27, mean: 0.27, median: 0.25, samples: 64, missing: 5, supplemented: 90, flags: [] },
  { branchId: '9217', brokerId: '9200', name: '凱基-松山', enabled: true, asOf: '2026-12-11', rate: 0.66, mean: 0.66, median: 0.7, samples: 41, missing: 2, supplemented: 60, flags: [] },
  { branchId: '9875', brokerId: '9800', name: '元大-土城永寧', enabled: false, asOf: '2026-12-11', rate: 0.5, mean: 0.5, median: null, samples: 12, missing: 6, supplemented: 15, flags: ['樣本不足'] },
];
