// netlify/functions/lib/nextday/outcome.mjs
//
// M3：T+1 結果回填與統計（PLAN §4）。沒有分鐘資料，採保守近似：
// - 開盤漲跌不在進場區間 → 未進場；開盤超過 skipIfOpenAbovePct 兩邊都不做。
// - 進場價＝開盤價；當日最低（放空看最高）碰到停損 → 一律算停損，否則收盤出場。
// - 成本：手續費買賣各 feeRatePct ＋ 當沖證交稅 dayTradeTaxPct。

import { keys } from './store.mjs';
import { disposedOn } from './strategies/signals.mjs';

// 四捨五入（正負對稱；先修掉浮點誤差，例如 −3.4349999）
const roundTo = (v, d) => (v === null || v === undefined || !Number.isFinite(v) ? null : (Math.sign(v) * Math.round(Number((Math.abs(v) * 10 ** d).toFixed(6)))) / 10 ** d);
const r2 = (v) => roundTo(v, 2);
const pct = (a, b) => (a === null || b === null || !b ? null : ((a - b) / b) * 100);

export const costPct = (cfg) => roundTo(cfg.feeRatePct * 2 + cfg.dayTradeTaxPct, 4);

/**
 * 單筆結果。
 * @param {object} p { code, name, strategy, label, riskLevel, position, marketState, historical }
 * @param {object|null} next T+1 的 stockDaily
 * @param {object} entryCfg config.entry
 * @param {object} cfg config.outcome
 */
export function computeOutcome(p, next, entryCfg, cfg) {
  const side = p.strategy === 'S2' ? 'short' : 'long';
  const base = {
    code: p.code, name: p.name, strategy: p.strategy, label: p.label ?? null, riskLevel: p.riskLevel ?? null,
    position: p.position ?? null, marketState: p.marketState ?? null, historical: Boolean(p.historical), side,
  };
  const empty = { entered: false, stopped: null, exitPrice: null, grossPct: null, netPct: null, win: null, flags: ['近似'] };
  if (!next || next.open === null || next.close === null || !next.prevClose) {
    return { ...base, prevClose: null, open: null, high: null, low: null, close: null, gapPct: null, toHighPct: null, toLowPct: null, o2cPct: null, ...empty, skipReason: 'T+1 無行情' };
  }
  const prices = {
    prevClose: next.prevClose, open: next.open, high: next.high, low: next.low, close: next.close,
    gapPct: r2(pct(next.open, next.prevClose)),
    toHighPct: r2(pct(next.high, next.open)),
    toLowPct: r2(pct(next.low, next.open)),
    o2cPct: r2(pct(next.close, next.open)),
  };
  if (!['S1', 'S2', 'CONTROL'].includes(p.strategy)) return { ...base, ...prices, ...empty, skipReason: '非 S1／S2' };

  const gap = pct(next.open, next.prevClose);
  if (gap > entryCfg.skipIfOpenAbovePct) return { ...base, ...prices, ...empty, skipReason: `開盤超過 +${entryCfg.skipIfOpenAbovePct}%` };
  const [lo, hi] = entryCfg[side].openRangePct;
  if (gap < lo || gap > hi) return { ...base, ...prices, ...empty, skipReason: '開盤不在進場區間' };

  const entry = next.open;
  const stopPrice = side === 'long' ? entry * (1 - cfg.stopLossPct / 100) : entry * (1 + cfg.stopLossPct / 100);
  const stopped = side === 'long' ? next.low !== null && next.low <= stopPrice : next.high !== null && next.high >= stopPrice;
  const exitPrice = stopped ? stopPrice : next.close;
  const gross = side === 'long' ? ((exitPrice - entry) / entry) * 100 : ((entry - exitPrice) / entry) * 100;
  const net = gross - costPct(cfg);
  return {
    ...base, ...prices, entered: true, skipReason: null, stopped, exitPrice: r2(exitPrice),
    grossPct: r2(gross), netPct: r2(net), win: net > 0, flags: ['近似'],
  };
}

/** 對照組：符合候選池量價與資格條件，但沒有觀察分點達到淨買門檻的股票。 */
export function selectControl({ stocks, branches, tradeDate }, poolCfg) {
  const hit = new Set(
    branches
      .filter((r) => r.side === 'buy' && ((r.netAmtK !== null && r.netAmtK >= poolCfg.branchNetAmtK) || (r.netLots !== null && r.netLots >= poolCfg.branchNetLots)))
      .map((r) => r.code),
  );
  return stocks.filter(
    (s) =>
      !hit.has(s.code) &&
      s.volume !== null && s.volume / 1000 >= poolCfg.minVolumeLots &&
      s.changePct !== null && s.changePct >= poolCfg.minChangePct &&
      s.dayTradeEligible === true &&
      disposedOn(s, tradeDate) === false,
  );
}

/** 統計一組結果（只算有進場的）。 */
export function summarize(key, segment, outcomes, minSample) {
  const entered = outcomes.filter((o) => o.entered);
  const nets = entered.map((o) => o.netPct);
  const wins = entered.filter((o) => o.win).length;
  const sum = nets.reduce((s, v) => s + v, 0);
  return {
    key, segment, count: outcomes.length, entered: entered.length, wins,
    winRate: entered.length ? r2((wins / entered.length) * 100) : null,
    avgNetPct: entered.length ? r2(sum / entered.length) : null,
    maxLossPct: entered.length ? r2(Math.min(...nets)) : null,
    sumNetPct: r2(sum),
    stopped: entered.filter((o) => o.stopped).length,
    sample: entered.length < minSample ? '不足' : null,
  };
}

/** 彙總多日結果成報表。 */
export function buildReport(days, { configVersion, cfg, now = new Date() }) {
  const all = days.flatMap((d) => d.outcomes.map((o) => ({ ...o, date: d.date })));
  const control = days.flatMap((d) => d.control.map((o) => ({ ...o, date: d.date })));
  const segments = (list) => [
    ['all', list],
    ['live', list.filter((o) => !o.historical)],
    ['historical', list.filter((o) => o.historical)],
  ];
  const groupBy = (field, list) => {
    const rows = [];
    const keysSeen = [...new Set(list.map((o) => o[field] ?? '—'))].sort();
    for (const k of keysSeen) {
      for (const [seg, l] of segments(list.filter((o) => (o[field] ?? '—') === k))) {
        if (l.length) rows.push(summarize(k, seg, l, cfg.minSampleForConclusion));
      }
    }
    return rows;
  };
  const traded = all.filter((o) => o.strategy === 'S1' || o.strategy === 'S2');
  const dates = days.map((d) => d.date).sort();
  return {
    generatedAt: now.toISOString(),
    configVersion,
    costPct: costPct(cfg),
    days: days.length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    groups: {
      strategy: groupBy('strategy', all),
      marketState: groupBy('marketState', traded),
      riskLevel: groupBy('riskLevel', traded),
      position: groupBy('position', traded),
      label: groupBy('label', all),
      control: [
        ...segments(control).filter(([, l]) => l.length).map(([seg, l]) => summarize('CONTROL', seg, l, cfg.minSampleForConclusion)),
        ...segments(all.filter((o) => o.strategy === 'S1')).filter(([, l]) => l.length).map(([seg, l]) => summarize('S1', seg, l, cfg.minSampleForConclusion)),
        // 只算系統建議要做的（部位 ≠ 不做）
        ...segments(all.filter((o) => o.strategy === 'S1' && o.position !== 'none')).filter(([, l]) => l.length).map(([seg, l]) => summarize('S1_ACTIONABLE', seg, l, cfg.minSampleForConclusion)),
      ],
    },
    recent: traded.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 50),
  };
}

/**
 * 計算訊號日 T 的結果（需要 T+1 的 stockDaily 已收集）。
 * @returns 摘要；T+1 尚無資料時回 skipped
 */
export async function outcomeDay(date, { store, config, now = new Date() }) {
  const signals = await store.get(keys.signals(date), { type: 'json' });
  if (!signals) return { date, skipped: '沒有訊號' };
  const tradeDate = signals.tradeDate;
  const index = await store.get(keys.index, { type: 'json' });
  if (index?.dates?.[tradeDate]?.tradingDay !== true) return { date, skipped: `T+1（${tradeDate}）尚未收集或非交易日` };

  const [nextStocks, stocks, branches] = await Promise.all([
    store.get(keys.stocks(tradeDate), { type: 'json' }),
    store.get(keys.stocks(date), { type: 'json' }),
    store.get(keys.branches(date), { type: 'json' }),
  ]);
  const nextBy = new Map((nextStocks || []).map((s) => [s.code, s]));
  const ms = signals.market?.state ?? null;
  const outcomes = signals.signals.map((s) =>
    computeOutcome({ ...s, marketState: ms, historical: signals.historical }, nextBy.get(s.code), config.entry, config.outcome),
  );
  const control = selectControl({ stocks: stocks || [], branches: branches || [], tradeDate }, config.pool).map((s) =>
    computeOutcome({ code: s.code, name: s.name, strategy: 'CONTROL', label: '對照組', marketState: ms, historical: signals.historical }, nextBy.get(s.code), config.entry, config.outcome),
  );
  const day = { date, tradeDate, computedAt: now.toISOString(), costPct: costPct(config.outcome), approx: true, outcomes, control };
  await store.setJSON(keys.outcomes(date), day);

  const idx = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  idx.dates[date] = { ...idx.dates[date], outcomes: { computedAt: day.computedAt, count: outcomes.length, entered: outcomes.filter((o) => o.entered).length } };
  await store.setJSON(keys.index, idx);
  return { date, tradeDate, count: outcomes.length, entered: day.outcomes.filter((o) => o.entered).length, control: control.length };
}

/** 重算報表並存 ref/report.json。 */
export async function refreshReport({ store, config, now = new Date() }) {
  const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  const dates = Object.entries(index.dates).filter(([, v]) => v.outcomes).map(([d]) => d).sort();
  const days = (await Promise.all(dates.map((d) => store.get(keys.outcomes(d), { type: 'json' })))).filter(Boolean);
  const report = buildReport(days, { configVersion: config.version, cfg: config.outcome, now });
  await store.setJSON(keys.report, report);
  return report;
}
