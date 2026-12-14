// netlify/functions/lib/nextday/holdings.mjs
//
// 分點庫存（2026-12-16 克拉克要求）：觀察分點當天大買／大賣的個股，往回累計 N 個交易日的逐日淨買賣，
// 估計分點「還剩多少張沒出清」（正：隔天可能出掉；負：可能回補）。
// 資料來源：富邦 zco0（單一分點對單一個股的逐日進出），每組一頁。
// 排程分批抓（每次在時限內能抓多少抓多少），進度存在 day/{D}/holdings.json，抓過的不重抓。

import { keys } from './store.mjs';
import { fetchZco0 } from './sources/fubon.mjs';

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

/** 只留上市櫃普通股（四位數、非 0 開頭、排除 91xx 存託憑證）。與前端 isCommonStock 相同。 */
export const isCommonStock = (code) => /^[1-9]\d{3}$/.test(String(code ?? '')) && !String(code).startsWith('91');

const sign = (r) => Math.sign(r.netAmtK ?? r.netLots ?? 0);
// 與前端排序相同：有金額的依 |金額|，只有張數的排後面依 |張數|
const compare = (a, b) => {
  const ha = a.netAmtK !== null && a.netAmtK !== undefined;
  const hb = b.netAmtK !== null && b.netAmtK !== undefined;
  if (ha !== hb) return ha ? -1 : 1;
  return ha ? Math.abs(b.netAmtK) - Math.abs(a.netAmtK) : Math.abs(b.netLots ?? 0) - Math.abs(a.netLots ?? 0);
};

/**
 * 要查的（分點、個股）：每個分點當天大買、大賣各前 top 名的普通股。
 * @returns {Array<{branchId, brokerId, code, name, side}>}
 */
export function holdingTargets(rows, top) {
  const byBranch = new Map();
  for (const r of rows || []) {
    if (!isCommonStock(r.code) || sign(r) === 0) continue;
    if (!byBranch.has(r.branchId)) byBranch.set(r.branchId, []);
    byBranch.get(r.branchId).push(r);
  }
  const out = [];
  for (const list of byBranch.values()) {
    for (const s of [1, -1]) {
      for (const r of list.filter((x) => sign(x) === s).sort(compare).slice(0, top)) {
        out.push({ branchId: r.branchId, brokerId: r.brokerId, code: r.code, name: r.name, side: s > 0 ? 'buy' : 'sell' });
      }
    }
  }
  return out;
}

/** zco0 逐日資料 → 庫存摘要。dates 為視窗內的交易日（升冪）；沒有紀錄的交易日視為 0。 */
export function summarizeHolding(rows, dates) {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const days = dates.map((d) => {
    const r = byDate.get(d);
    return { date: d, buyLots: r?.buyLots ?? 0, sellLots: r?.sellLots ?? 0, netLots: r?.netLots ?? 0 };
  });
  return { netLots: days.reduce((s, d) => s + d.netLots, 0), days };
}

/**
 * 分批更新 D 日的分點庫存。
 * @returns {{ date, total, done, fetched, errors, remaining }}
 */
export async function updateHoldings(date, { store, config, fetchImpl, now = new Date(), budgetMs = null, log = () => {} }) {
  const cfg = config.holdings;
  const started = Date.now();
  const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  if (index.dates?.[date]?.tradingDay !== true) return { date, skipped: '非交易日或尚未收集' };
  const rows = await store.get(keys.branches(date), { type: 'json' });
  if (!rows) return { date, skipped: '當日分點資料不存在' };
  const dates = Object.entries(index.dates).filter(([d, v]) => d <= date && v.tradingDay === true).map(([d]) => d).sort().slice(-cfg.windowDays);

  const prev = (await store.get(keys.holdings(date), { type: 'json' })) || null;
  const items = prev?.windowDays === cfg.windowDays ? { ...prev.items } : {};
  const targets = holdingTargets(rows, cfg.topPerSide);
  let fetched = 0;
  const errors = [];
  for (const t of targets) {
    const key = `${t.branchId}:${t.code}`;
    if (items[key]?.days) continue;
    if (budgetMs && Date.now() - started > budgetMs) break;
    if (fetched > 0) await sleep(cfg.pauseMs ?? 500);
    fetched++;
    try {
      const z = await fetchZco0({ code: t.code, a: t.brokerId, b: t.branchId, from: dates[0], to: date }, { fetchImpl, timeoutMs: cfg.timeoutMs ?? 8000 });
      // 富邦還沒更新到 D 日：先不寫，下一次再抓
      if (!z.some((r) => r.date === date)) {
        errors.push(`${key} 尚無 ${date} 資料`);
        continue;
      }
      items[key] = { branchId: t.branchId, code: t.code, name: t.name, side: t.side, ...summarizeHolding(z, dates) };
    } catch (err) {
      errors.push(`${key} ${String(err?.message || err)}`);
    }
  }
  const done = targets.filter((t) => items[`${t.branchId}:${t.code}`]?.days).length;
  const value = {
    date, windowDays: cfg.windowDays, from: dates[0], to: date, computedAt: now.toISOString(),
    total: targets.length, done, items,
  };
  await store.setJSON(keys.holdings(date), value);
  log(`${date} 庫存 ${done}/${targets.length}（本次抓 ${fetched}）`);
  return { date, total: targets.length, done, fetched, errors, remaining: targets.length - done };
}
