// netlify/functions/lib/nextday/strategies/market.mjs
// M 大盤濾網（PLAN §3.7）：由上往下，先符合者為準。

/**
 * @param {object} market marketDaily
 * @param {object} cfg config.marketFilter
 * @returns {{ state: 'bearish'|'neutral'|'bullish', flags: string[], reasons: string[] }}
 */
export function marketState(market, cfg) {
  const flags = [];
  const reasons = [];
  const chg = market?.taiexChangePct ?? null;
  const ratio = market?.advancerRatio ?? null;

  if (chg === null || ratio === null) flags.push('資料不足');
  if (chg !== null && chg <= cfg.bearishTaiexDropPct) reasons.push(`加權跌 ${chg}%（≤ ${cfg.bearishTaiexDropPct}%）`);
  if (ratio !== null && ratio < cfg.bearishAdvancerRatioPct) reasons.push(`上漲家數比例 ${ratio}%（< ${cfg.bearishAdvancerRatioPct}%）`);
  if (reasons.length) return { state: 'bearish', flags, reasons };

  if (market?.taiexMa20 === null || market?.taiexMa20 === undefined || market?.taiexClose === null) {
    return { state: 'neutral', flags: [...new Set([...flags, '資料不足'])], reasons: ['20 日線資料不足'] };
  }
  if (market.taiexClose < market.taiexMa20) {
    return { state: 'neutral', flags, reasons: [`加權在 20 日線下（${market.taiexVsMa20Pct}%）`] };
  }
  return { state: 'bullish', flags, reasons: [`加權在 20 日線上（+${market.taiexVsMa20Pct}%）`] };
}
