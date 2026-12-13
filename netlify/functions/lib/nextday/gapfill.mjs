// netlify/functions/lib/nextday/gapfill.mjs
//
// 回吐率缺值補值（PLAN §3.2）：T 日觀察分點買超某股，但 T+1 該股不在分點明細榜上 → 用富邦 zco0
// 查這個分點對這檔股票的逐日進出，取 T+1 的淨買賣張數。該日沒有紀錄即淨買賣為 0。
// 結果存在 ref/zco0-supplement.json：{ "T+1 日期": { "分點:代號": 淨張數 } }。

import { keys } from './store.mjs';
import { fetchZco0 } from './sources/fubon.mjs';
import { isReplaySample } from './strategies/replay.mjs';

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
export const isCommon = (code) => /^[1-9]\d{3}$/.test(code);

export async function loadSupplement(store) {
  return (await store.get(keys.supplement, { type: 'json' })) || {};
}

/** 回吐率用的查表函式：有補值回傳淨張數，否則 undefined。 */
export const supplementLookup = (supp) => (branchId, code, date) => supp?.[date]?.[`${branchId}:${code}`];

/**
 * 找出缺值：T 日買超（有張數、達最小樣本）且 T+1 不在榜上、也還沒補過的（分點、個股、T+1）。
 * @param {Array<{date, rows}>} days 依日期排序的 branchDaily
 * @returns {Array<{branchId, brokerId, code, date}>} date 為 T+1，新的在前
 */
export function findGaps(days, supp, cfg) {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const gaps = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const t = sorted[i];
    const t1 = sorted[i + 1];
    const present = new Set(t1.rows.map((r) => `${r.branchId}:${r.code}`));
    for (const r of t.rows) {
      // 只補會用到的樣本；zco0 是張數，T 日要有張數才能相除
      if (!isReplaySample(r, cfg) || r.netLots === null) continue;
      const key = `${r.branchId}:${r.code}`;
      if (present.has(key) || supp?.[t1.date]?.[key] !== undefined) continue;
      gaps.push({ branchId: r.branchId, brokerId: r.brokerId, code: r.code, date: t1.date });
    }
  }
  return gaps.sort((a, b) => b.date.localeCompare(a.date));
}

/** 依（分點、個股）分組，一頁 zco0 涵蓋該組所有缺值日期。新的組在前。 */
export function groupGaps(gaps) {
  const map = new Map();
  for (const g of gaps) {
    const k = `${g.branchId}:${g.code}`;
    const e = map.get(k) ?? { branchId: g.branchId, brokerId: g.brokerId, code: g.code, dates: [] };
    e.dates.push(g.date);
    map.set(k, e);
  }
  return [...map.values()].map((e) => ({ ...e, from: e.dates.reduce((a, b) => (a < b ? a : b)), to: e.dates.reduce((a, b) => (a > b ? a : b)) }));
}

/**
 * 補值。tradingDates 用來判斷「區間內沒有紀錄的交易日 = 0」。
 * @returns {{ pages, filled, errors, remaining }}
 */
export async function fillGaps({ store, days, tradingDates, cfg, fetchImpl, maxPages = Infinity, budgetMs = null, log = () => {} }) {
  const started = Date.now();
  const supp = await loadSupplement(store);
  const groups = groupGaps(findGaps(days, supp, cfg));
  const tradingSet = new Set(tradingDates);
  let pages = 0;
  let filled = 0;
  const errors = [];
  for (const g of groups) {
    if (pages >= maxPages || (budgetMs && Date.now() - started > budgetMs)) break;
    if (pages > 0) await sleep(cfg.gapfillPauseMs ?? 500);
    pages++;
    try {
      const rows = await fetchZco0({ code: g.code, a: g.brokerId, b: g.branchId, from: g.from, to: g.to }, { fetchImpl });
      const byDate = new Map(rows.map((r) => [r.date, r.netLots]));
      for (const d of g.dates) {
        if (!tradingSet.has(d)) continue;
        supp[d] = supp[d] || {};
        supp[d][`${g.branchId}:${g.code}`] = byDate.get(d) ?? 0;
        filled++;
      }
      log(`${g.branchId} ${g.code} ${g.from}~${g.to}：補 ${g.dates.length} 筆`);
    } catch (err) {
      errors.push(`${g.branchId}:${g.code} ${String(err?.message || err)}`);
    }
  }
  if (filled) await store.setJSON(keys.supplement, supp);
  return { pages, filled, errors, remaining: Math.max(0, groups.length - pages) };
}
