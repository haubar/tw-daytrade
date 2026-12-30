// netlify/functions/lib/nextday/strategies/signals.mjs
//
// S1／S2 候選池、標籤、進出場條件與部位建議（PLAN §3.1、§3.4、§3.4a、§3.5）。純函式。

import { scorePressure, scoreRisk, scoreSupport } from './scoring.mjs';
import { limitUpPrice } from './util.mjs';
import { FUBON_HOST } from '../sources/fubon.mjs';

const FUBON_STOCK = (code) => `${FUBON_HOST}/z/zc/zco/zco_${code}.djhtm`;

/** T+1 是否落在任何處置期間內。disposal 為 null（來源失敗）回 null。 */
export function disposedOn(stock, tradeDate) {
  if (!Array.isArray(stock.disposal)) return null;
  return stock.disposal.some((d) => d.from <= tradeDate && tradeDate <= d.to);
}

/**
 * 候選池（§3.1）。回傳 { pool: [{stock, branchRows, shortOnly, flags}], excluded: [{code, reason}] }
 * shortOnly：當天漲 3%～6%，只能列放空（S2），判斷成做多也不列。
 */
export function selectPool({ stocks, branches, tradeDate }, cfg) {
  const byCode = new Map(stocks.map((s) => [s.code, s]));
  const rowsByCode = new Map();
  for (const r of branches) rowsByCode.set(r.code, [...(rowsByCode.get(r.code) || []), r]);

  const pool = [];
  const excluded = [];
  for (const [code, rows] of rowsByCode) {
    const stock = byCode.get(code);
    if (!stock) continue; // 不是普通股（ETF 等）
    const hit = rows.some(
      (r) => r.side === 'buy' && ((r.netAmtK !== null && r.netAmtK >= cfg.branchNetAmtK) || (r.netLots !== null && r.netLots >= cfg.branchNetLots)),
    );
    if (!hit) continue;
    const volLots = stock.volume === null ? null : stock.volume / 1000;
    if (volLots === null || volLots < cfg.minVolumeLots) continue;
    if (stock.changePct === null) continue;
    // 漲幅 ≥ minChangePct（6%）：做多、放空都看。漲 s2MinChangePct（3%）～6%：只看放空（2026-12-25 克拉克決定）
    const shortOnly = stock.changePct < cfg.minChangePct;
    if (shortOnly && !(isFinite(cfg.s2MinChangePct) && stock.changePct >= cfg.s2MinChangePct)) continue;
    // 千金股：克拉克不做股價這麼高的（2026-12-16）
    if (cfg.maxClose && stock.close !== null && stock.close >= cfg.maxClose) {
      excluded.push({ code, name: stock.name, reason: `股價 ${stock.close} 元，≥ ${cfg.maxClose} 元（千金股）` });
      continue;
    }
    const disposed = disposedOn(stock, tradeDate);
    if (disposed) {
      excluded.push({ code, name: stock.name, reason: `T+1（${tradeDate}）在處置期間` });
      continue;
    }
    if (stock.dayTradeEligible === false) {
      excluded.push({ code, name: stock.name, reason: 'T 日不在可當沖名單' });
      continue;
    }
    pool.push({
      stock,
      branchRows: rows,
      shortOnly,
      flags: [shortOnly ? '只看放空' : null, disposed === null ? '處置資料不足' : null, stock.dayTradeEligible === null ? '當沖資格未知' : null].filter(Boolean),
    });
  }
  return { pool, excluded };
}

export function labelOf(pressure, support, cfg) {
  if (pressure === null || support === null) return '無優勢';
  const p = pressure >= cfg.pressureHigh;
  const s = support >= cfg.supportHigh;
  // 放空門檻可低於 pressureHigh（試行）；S1／多空拉鋸的分界仍用 pressureHigh
  if (!s && pressure >= (cfg.s2PressureMin ?? cfg.pressureHigh)) return '倒貨風險高';
  if (p && s) return '多空拉鋸';
  if (!p && s) return '偏多觀察';
  return '無優勢';
}

/** 部位建議：大盤與風險取較保守者（§3.4a 最後一點）。 */
export function positionOf({ side, marketState, riskLevel }) {
  if (riskLevel === 'high') return 'none';
  if (side === 'long' && marketState === 'bearish') return 'none';
  if (riskLevel === 'medium' || marketState === 'neutral' || riskLevel === null) return 'half';
  return 'full';
}

/**
 * 產生單檔訊號。
 * @param {object} input { stock, history, branchRows, replayRates, concentration5dPct, market: {state}, poolFlags, tradeDate }
 */
export function buildSignal(input, config) {
  const { stock, history, branchRows, replayRates, concentration5dPct, market, poolFlags = [] } = input;
  const pressure = scorePressure({ stock, branchRows, replayRates }, config.pressure);
  const support = scoreSupport({ stock, concentration5dPct, marketState: market.state }, config.support);
  const label = labelOf(pressure.score, support.score, config.labels);

  let strategy = label === '偏多觀察' ? 'S1' : label === '倒貨風險高' ? 'S2' : 'NONE';
  // 漲 3%～6% 的股票只看放空
  if (input.shortOnly && strategy === 'S1') strategy = 'NONE';
  const side = strategy === 'S2' ? 'short' : 'long';
  const risk = scoreRisk({ history, side, marketState: market.state }, config.risk);
  const flags = new Set([...poolFlags, ...pressure.flags, ...support.flags, ...risk.flags]);
  if (stock.attention) flags.add('注意股');

  // 放空硬性排除
  if (strategy === 'S2') {
    if (stock.suspendShortFirst === true) {
      flags.add('暫停先賣後買');
      strategy = 'NONE';
    } else if (risk.limitUp && stock.high === stock.low) {
      flags.add('漲停鎖死');
      strategy = 'NONE';
    } else if (stock.suspendShortFirst === null) {
      flags.add('先賣後買資格未知');
    }
    if (strategy === 'S2' && pressure.score < config.labels.pressureHigh) flags.add('試行門檻');
  }

  const position = strategy === 'NONE' ? 'none' : positionOf({ side, marketState: market.state, riskLevel: risk.level });
  const entryCfg = config.entry[side];
  return {
    code: stock.code,
    name: stock.name,
    market: stock.market,
    industry: stock.industry,
    hotSectors: input.hotSectors ?? [],
    strategy,
    label,
    pressure: pressure.score,
    support: support.score,
    risk: risk.score,
    riskLevel: risk.level,
    position,
    close: stock.close,
    changePct: stock.changePct,
    volumeLots: stock.volume === null ? null : Math.round(stock.volume / 1000),
    factors: { pressure: pressure.factors, support: support.factors, risk: risk.factors },
    branches: pressure.branches,
    entry:
      strategy === 'NONE'
        ? null
        : {
            side,
            openRangePct: entryCfg.openRangePct,
            skipIfOpenAbovePct: config.entry.skipIfOpenAbovePct,
            trigger: entryCfg.trigger,
            stopLoss: entryCfg.stopLoss,
            exit: entryCfg.exit,
            // T+1 的漲停價（以 T 日收盤為基準）。risk.limitUpPrice 是 T 日的漲停價，用來判斷 T 日是否漲停
            limitUpPrice: limitUpPrice(stock.close),
          },
    flags: [...flags],
    trendTags: [],
    fubonUrl: FUBON_STOCK(stock.code),
    backfilled: false,
  };
}

/** 排序：S1 依 support − risk、S2 依 pressure − risk，高風險排最後（SIGNAL_SCHEMA）。 */
export function sortSignals(signals) {
  const key = (s) => {
    const base = s.strategy === 'S2' ? (s.pressure ?? 0) : (s.support ?? 0);
    return base - (s.risk ?? 0);
  };
  return [...signals].sort((a, b) => {
    const ha = a.riskLevel === 'high' ? 1 : 0;
    const hb = b.riskLevel === 'high' ? 1 : 0;
    if (ha !== hb) return ha - hb;
    return key(b) - key(a);
  });
}
