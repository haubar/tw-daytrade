// netlify/functions/lib/nextday/predict.mjs
//
// 自選預測（2026-12-25 克拉克要求）：對任一檔股票，用跟每日清單同一套條件（buildSignal）算出「隔天」的預測。
// - 這檔在當天清單上：直接用清單的訊號（computed: false）
// - 不在清單上：用當天收盤資料自己算（computed: true，標「自選試算」），並說明為什麼沒進候選池
// 只讀 Blobs，不寫入。5 日籌碼集中度只有候選股才有抓（快取在 part/zco5-代號），沒有就算缺值。

import { keys } from './store.mjs';
import { nextTradingDate, tradingDatesUpTo } from './score.mjs';
import { marketState } from './strategies/market.mjs';
import { buildSignal, disposedOn } from './strategies/signals.mjs';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const wan = (k) => `${Math.round(k / 10).toLocaleString('en-US')} 萬`; // 仟元 → 萬（後面直接接「元」）

/**
 * 候選池的每一個條件（跟 selectPool 同一套），逐項回報有沒有過。
 * @returns {{ inPool: boolean, checks: [{ label, pass: boolean|null, detail }] }}
 */
export function poolCheck({ stock, branchRows = [], tradeDate }, cfg) {
  const buys = branchRows.filter((r) => r.side === 'buy');
  const best = buys.reduce((m, r) => Math.max(m, r.netAmtK ?? 0), 0);
  const bestLots = buys.reduce((m, r) => Math.max(m, r.netLots ?? 0), 0);
  const hit = buys.some((r) => (r.netAmtK !== null && r.netAmtK >= cfg.branchNetAmtK) || (r.netLots !== null && r.netLots >= cfg.branchNetLots));
  const volLots = isNum(stock?.volume) ? stock.volume / 1000 : null;
  const disposed = stock ? disposedOn(stock, tradeDate) : null;
  const checks = [
    {
      label: `隔日沖分點淨買 ≥ ${wan(cfg.branchNetAmtK)}元或 ≥ ${cfg.branchNetLots} 張`,
      pass: hit,
      detail: buys.length ? `觀察分點最多淨買 ${best ? `${wan(best)}元` : ''}${best && bestLots ? '／' : ''}${bestLots ? `${Math.round(bestLots).toLocaleString('en-US')} 張` : ''}` : '5 家觀察分點都沒有買超',
    },
    { label: `成交量 ≥ ${cfg.minVolumeLots.toLocaleString('en-US')} 張`, pass: volLots === null ? null : volLots >= cfg.minVolumeLots, detail: volLots === null ? '沒有資料' : `${Math.round(volLots).toLocaleString('en-US')} 張` },
    {
      // 漲 ≥ 6% 做多放空都看；3%～6% 只看放空
      label: `當天漲幅 ≥ ${cfg.s2MinChangePct ?? cfg.minChangePct}%（≥ ${cfg.minChangePct}% 才看做多）`,
      pass: isNum(stock?.changePct) ? stock.changePct >= (cfg.s2MinChangePct ?? cfg.minChangePct) : null,
      detail: isNum(stock?.changePct)
        ? `${stock.changePct > 0 ? '+' : ''}${stock.changePct}%${stock.changePct >= (cfg.s2MinChangePct ?? cfg.minChangePct) && stock.changePct < cfg.minChangePct ? '，只看放空' : ''}`
        : '沒有資料',
    },
    { label: `股價 < ${cfg.maxClose} 元（不做千金股）`, pass: isNum(stock?.close) ? stock.close < cfg.maxClose : null, detail: isNum(stock?.close) ? `${stock.close} 元` : '沒有資料' },
    { label: '隔天不在處置期間', pass: disposed === null ? null : !disposed, detail: disposed === null ? '處置資料不足' : disposed ? '在處置期間' : '沒有處置' },
    { label: '可以當沖', pass: stock?.dayTradeEligible === undefined || stock?.dayTradeEligible === null ? null : stock.dayTradeEligible, detail: stock?.dayTradeEligible === false ? '不在可當沖名單' : stock?.dayTradeEligible ? '可當沖' : '資格未知' },
  ];
  return { inPool: checks.every((c) => c.pass !== false), checks };
}

const MARKET_STATES = new Set(['bullish', 'neutral', 'bearish']);
/** 部位建議的原因（跟 positionOf 同一套：風險高不做、做多遇大盤偏空不做、風險中或大盤中性做半倉）。 */
export function positionReason(sig) {
  if (!sig || sig.strategy === 'NONE') return '';
  const m = [...(sig.factors?.risk ?? []), ...(sig.factors?.support ?? [])].map((f) => f.value).find((v) => MARKET_STATES.has(v));
  if (sig.riskLevel === 'high') return '因為當沖風險高';
  if (sig.entry?.side !== 'short' && m === 'bearish') return '因為當天大盤偏空，系統偏空時不做多';
  if (sig.riskLevel === 'medium') return '因為當沖風險中等';
  if (m === 'neutral') return '因為當天大盤中性';
  if (sig.riskLevel === null) return '因為風險資料不足';
  return '';
}

/**
 * 讀某一天算預測要的資料（給多檔共用）。
 * @returns {Promise<object|null>} 沒有當天個股資料回 null
 */
export async function loadPredictContext(store, index, date, codes) {
  const tradeDates = tradingDatesUpTo(index, date);
  const recent5 = tradeDates.slice(-5);
  const get = (k) => store.get(k, { type: 'json' });
  const [signalsDay, branches, market, ...stockDays] = await Promise.all([
    get(keys.signals(date)),
    get(keys.branches(date)),
    get(keys.market(date)),
    ...recent5.map((d) => get(keys.stocks(d))),
  ]);
  const stocks = stockDays.at(-1);
  if (!stocks?.length || recent5.at(-1) !== date) return null;
  const want = new Set(codes);
  const history = new Map();
  for (const day of stockDays) for (const s of day ?? []) if (want.has(s.code)) history.set(s.code, [...(history.get(s.code) ?? []), s]);
  const conc = new Map(
    await Promise.all(codes.map(async (c) => [c, (await get(keys.part(date, `zco5-${c}`)))?.pct ?? null])),
  );
  // 當天清單還沒算出來、或清單記的隔天其實休市時，用索引＋交易日曆推隔天
  const tradeDate = signalsDay?.tradeDate && index?.dates?.[signalsDay.tradeDate]?.tradingDay !== false ? signalsDay.tradeDate : nextTradingDate(date, index);
  return {
    date, tradeDate, signalsDay, market, stocks: new Map(stocks.filter((s) => want.has(s.code)).map((s) => [s.code, s])),
    branches: branches ?? [], history, conc,
    replayRates: new Map(Object.entries(signalsDay?.replay ?? {})),
  };
}

/** 一檔股票在 ctx.date 收盤後的預測（給 ctx.tradeDate 用）。 */
export function predictStock(code, ctx, config) {
  if (!ctx) return null;
  const stock = ctx.stocks.get(code);
  if (!stock) return { date: ctx.date, tradeDate: ctx.tradeDate, available: false, reason: '這天沒有這檔的收盤資料' };
  const branchRows = ctx.branches.filter((r) => r.code === code);
  const pool = poolCheck({ stock, branchRows, tradeDate: ctx.tradeDate }, config.pool);
  const listed = (ctx.signalsDay?.signals ?? []).find((s) => s.code === code) ?? null;
  const excluded = (ctx.signalsDay?.excluded ?? []).find((s) => s.code === code) ?? null;
  if (listed) return { date: ctx.date, tradeDate: ctx.tradeDate, available: true, onList: true, computed: false, signal: listed, positionReason: positionReason(listed), pool, excluded: null };
  const m = marketState(ctx.market, config.marketFilter);
  const shortOnly = isNum(stock.changePct) && stock.changePct < config.pool.minChangePct && stock.changePct >= (config.pool.s2MinChangePct ?? Infinity);
  const sig = buildSignal(
    {
      stock,
      history: ctx.history.get(code) ?? [stock],
      branchRows,
      replayRates: ctx.replayRates,
      concentration5dPct: ctx.conc.get(code) ?? null,
      market: m,
      poolFlags: ['自選試算', ...(shortOnly ? ['只看放空'] : [])],
      tradeDate: ctx.tradeDate,
      shortOnly,
    },
    config,
  );
  return { date: ctx.date, tradeDate: ctx.tradeDate, available: true, onList: false, computed: true, signal: sig, positionReason: positionReason(sig), pool, excluded: excluded?.reason ?? null };
}
