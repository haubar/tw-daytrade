// netlify/functions/lib/nextday/strategies/replay.mjs
//
// 分點回吐率（PLAN §3.2）：分點 T+1 淨賣張數 ÷ T 日淨買張數，限制 0–1，取近 N 個交易日平均（cfg.aggregate 可改中位數）。
// - 只用 T+1 ≤ asOfDate 的樣本（不可用到未來資料）。
// - T+1 該股不在分點明細榜上（買超、賣超前 50 都沒有）→ 樣本記缺值，不當 0。
// - 樣本 < minSamples → 以 defaultRate 計並標示「樣本不足」。
// - 只用普通股樣本；同一筆樣本兩天都用張數，沒有張數時兩天都用金額（仟元）。

import { median } from './util.mjs';

/**
 * 回吐率樣本條件（2026-12-14 決定）：普通股、分點買超、T 日漲幅 ≥ sampleMinChangePct，
 * 且淨買 ≥ sampleNetLots 張或 ≥ sampleNetAmtK 仟元。row.changePct 由收集程式寫入。
 */
export function isReplaySample(r, cfg) {
  if (r.side !== 'buy' || !/^[1-9]\d{3}$/.test(r.code)) return false;
  if (r.changePct === null || r.changePct === undefined || r.changePct < cfg.sampleMinChangePct) return false;
  return (r.netLots !== null && r.netLots >= cfg.sampleNetLots) || (r.netAmtK !== null && r.netAmtK >= cfg.sampleNetAmtK);
}

const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);

/**
 * @param {Array<{date:string, rows:Array}>} days 依日期排序的 branchDaily（每天全部分點列）
 * @param {string} asOfDate 訊號日 T；樣本的 T+1 必須 ≤ asOfDate
 * @param {object} cfg config.pressure.replay
 * @param {(branchId, code, date) => number|undefined} [supplement] zco0 補值查表（T+1 不在榜上時使用）
 * @returns {Map<string, {rate:number, median:number|null, samples:number, missing:number, flags:string[]}>} key = branchId
 */
export function computeReplayRates(days, asOfDate, cfg, supplement = null) {
  const sorted = [...days].filter((d) => d.date <= asOfDate).sort((a, b) => a.date.localeCompare(b.date));
  // 第 i 天的樣本需要第 i+1 天；只取最後 windowDays 個「T 日」
  const pairs = [];
  for (let i = 0; i + 1 < sorted.length; i++) pairs.push([sorted[i], sorted[i + 1]]);
  const window = pairs.slice(-cfg.windowDays);

  const byBranch = new Map();
  const ensure = (id) => {
    if (!byBranch.has(id)) byBranch.set(id, { rates: [], missing: 0, supplemented: 0 });
    return byBranch.get(id);
  };

  const isCommon = (code) => /^[1-9]\d{3}$/.test(code); // 只用普通股（排除 ETF 等）
  for (const [t, t1] of window) {
    const next = new Map();
    for (const r of t1.rows) {
      if (!isCommon(r.code)) continue;
      const k = `${r.branchId}:${r.code}`;
      const e = next.get(k) ?? { lots: null, amt: null };
      if (r.netLots !== null) e.lots = (e.lots ?? 0) + r.netLots;
      if (r.netAmtK !== null) e.amt = (e.amt ?? 0) + r.netAmtK;
      next.set(k, e);
    }
    for (const r of t.rows) {
      if (!isReplaySample(r, cfg)) continue;
      const acc = ensure(r.branchId);
      const n = next.get(`${r.branchId}:${r.code}`);
      // 同單位才相除：張數優先，沒有就用金額
      let rate = null;
      if (n && r.netLots !== null && n.lots !== null && r.netLots > 0) rate = -n.lots / r.netLots;
      else if (n && r.netAmtK !== null && n.amt !== null && r.netAmtK > 0) rate = -n.amt / r.netAmtK;
      else if (!n && r.netLots !== null && r.netLots > 0 && supplement) {
        const v = supplement(r.branchId, r.code, t1.date);
        if (v !== undefined && v !== null) {
          rate = -v / r.netLots;
          acc.supplemented++;
        }
      }
      if (rate === null) {
        acc.missing++;
        continue;
      }
      acc.rates.push(Math.max(0, Math.min(1, rate)));
    }
  }

  const out = new Map();
  for (const [id, acc] of byBranch) {
    const m = median(acc.rates);
    const avg = mean(acc.rates);
    const value = cfg.aggregate === 'median' ? m : avg;
    const enough = acc.rates.length >= cfg.minSamples;
    out.set(id, {
      rate: enough ? value : cfg.defaultRate,
      mean: avg,
      median: m,
      samples: acc.rates.length,
      missing: acc.missing,
      supplemented: acc.supplemented,
      flags: enough ? [] : ['樣本不足'],
    });
  }
  return out;
}
