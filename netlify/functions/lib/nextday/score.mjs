// netlify/functions/lib/nextday/score.mjs
//
// M2 計分：讀 M1 收集的資料 → 候選池 → 壓力／承接／風險 → 訊號 → 寫 day/{date}/signals.json。
//
// 寫入規則（PLAN §4）：
// - mode 'initial'（18:45）：當天還沒有 signals.json 才寫；已存在就不動。
// - mode 'fill'（22:45）：沒有 signals.json 就整份計算（標示補算）；已存在則只加入「新出現的候選股」並標示補算，原有訊號不改。
// - mode 'historical'（本機重建歷史）：一律重算覆寫，day 層級標 historical: true。
// - 只讀 T 日（含）以前的資料，不會用到未來資料。

import { keys } from './store.mjs';
import { fetchZcoTotals } from './sources/fubon.mjs';
import { computeReplayRates } from './strategies/replay.mjs';
import { loadSupplement, supplementLookup } from './gapfill.mjs';
import { marketState } from './strategies/market.mjs';
import { buildSignal, selectPool, sortSignals } from './strategies/signals.mjs';
import { buildCodeToSectors, DEFAULT_SECTORS } from '../sector-classification.mjs';
import { formatTaiwanIsoDate, getNextTradingDay } from '../trading-day.mjs';

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
const round2 = (v) => Math.round(v * 100) / 100;

export function nextTradingDate(date) {
  return formatTaiwanIsoDate(getNextTradingDay(new Date(`${date}T12:00:00+08:00`)));
}

/** 從索引取 ≤ date 的交易日（依日期排序）。 */
export function tradingDatesUpTo(index, date) {
  return Object.entries(index?.dates || {})
    .filter(([d, v]) => d <= date && v.tradingDay === true)
    .map(([d]) => d)
    .sort();
}

/** 類股強弱：各產業平均漲跌幅與候選股數（全部普通股計算平均）。 */
export function sectorSummary(stocks, signals) {
  const map = new Map();
  for (const s of stocks) {
    if (!s.industry || s.changePct === null) continue;
    const e = map.get(s.industry) ?? { industry: s.industry, n: 0, sum: 0, count: 0 };
    e.n++;
    e.sum += s.changePct;
    map.set(s.industry, e);
  }
  for (const sig of signals) {
    const e = map.get(sig.industry);
    if (e) e.count++;
  }
  return [...map.values()]
    .map((e) => ({ industry: e.industry, stocks: e.n, count: e.count, avgChangePct: round2(e.sum / e.n) }))
    .sort((a, b) => b.avgChangePct - a.avgChangePct);
}

/**
 * 5 日集中度：(前 15 大買超 − 前 15 大賣超) ÷ 5 日成交量。結果快取在 part/zco5-{code}.json。
 */
async function concentration5d({ store, date, code, dates5, volLots5, fetchImpl, cfg, deadline }) {
  const cacheKey = keys.part(date, `zco5-${code}`);
  const cached = await store.get(cacheKey, { type: 'json' });
  if (cached) return cached;
  if (dates5.length < 5 || volLots5 === null || !volLots5) return { pct: null, error: '5 日成交量資料不足' };
  if (deadline && Date.now() > deadline) return { pct: null, error: '超過時限，未抓取' };
  try {
    const t = await fetchZcoTotals(code, dates5[0], date, { fetchImpl, timeoutMs: cfg.timeoutMs ?? 8000 });
    const value = { pct: round2(((t.buyLots - t.sellLots) / volLots5) * 100), buyLots: t.buyLots, sellLots: t.sellLots, volLots5 };
    await store.setJSON(cacheKey, value);
    return value;
  } catch (err) {
    return { pct: null, error: String(err?.message || err) };
  }
}

export async function scoreDay(date, { store, config, fetchImpl, mode = 'initial', now = new Date() }) {
  const startedAt = Date.now();
  // 時限只給排程（30 秒上限）用；本機重建歷史不設時限，避免集中度因「超過時限」而缺值
  const deadline = mode !== 'historical' && config.score?.budgetMs ? startedAt + config.score.budgetMs : null;
  const existing = await store.get(keys.signals(date), { type: 'json' });
  if (existing && mode === 'initial') return { date, skipped: '已有訊號，不重寫', count: existing.signals.length };

  const index = await store.get(keys.index, { type: 'json' });
  const status = index?.dates?.[date];
  if (!status || status.tradingDay !== true) return { date, skipped: '非交易日或尚未收集' };

  const tradeDates = tradingDatesUpTo(index, date);
  const windowDates = tradeDates.slice(-(config.pressure.replay.windowDays + 1));
  const recent5 = tradeDates.slice(-5);

  const [stocks, branches, market] = await Promise.all([
    store.get(keys.stocks(date), { type: 'json' }),
    store.get(keys.branches(date), { type: 'json' }),
    store.get(keys.market(date), { type: 'json' }),
  ]);
  if (!stocks?.length || !branches) return { date, skipped: '當日個股或分點資料不存在' };

  const branchHistory = await Promise.all(
    windowDates.map(async (d) => ({ date: d, rows: d === date ? branches : (await store.get(keys.branches(d), { type: 'json' })) || [] })),
  );
  const stockHistory = await Promise.all(
    recent5.map(async (d) => (d === date ? stocks : (await store.get(keys.stocks(d), { type: 'json' })) || [])),
  );
  const historyByCode = new Map();
  for (const day of stockHistory) for (const s of day) historyByCode.set(s.code, [...(historyByCode.get(s.code) || []), s]);

  const replayRates = computeReplayRates(branchHistory, date, config.pressure.replay, supplementLookup(await loadSupplement(store)));
  const m = marketState(market, config.marketFilter);
  const tradeDate = nextTradingDate(date);
  const { pool, excluded } = selectPool({ stocks, branches, tradeDate }, config.pool);
  const sectorMap = buildCodeToSectors();
  const sectorName = new Map(DEFAULT_SECTORS.map((s) => [s.id, s.name]));

  const existingCodes = new Set((existing?.signals || []).map((s) => s.code));
  const targets = mode === 'fill' && existing ? pool.filter((p) => !existingCodes.has(p.stock.code)) : pool;

  const signals = [];
  const notes = [];
  for (const [i, p] of targets.entries()) {
    const hist = historyByCode.get(p.stock.code) || [p.stock];
    const vol5 = hist.length >= 5 && hist.every((h) => h.volume !== null) ? hist.reduce((s, h) => s + h.volume / 1000, 0) : null;
    if (i > 0) await sleep(config.score?.zcoPauseMs ?? 500);
    const conc = await concentration5d({
      store, date, code: p.stock.code, dates5: recent5, volLots5: vol5, fetchImpl, cfg: config.score ?? {}, deadline,
    });
    if (conc.error) notes.push(`${p.stock.code} 集中度：${conc.error}`);
    const sig = buildSignal(
      {
        stock: p.stock,
        history: hist,
        branchRows: p.branchRows,
        replayRates,
        concentration5dPct: conc.pct,
        market: m,
        poolFlags: p.flags,
        hotSectors: (sectorMap.get(p.stock.code) || []).map((id) => sectorName.get(id)),
        tradeDate,
      },
      config,
    );
    if (mode === 'fill') {
      sig.backfilled = true;
      sig.flags = [...new Set([...sig.flags, '補算'])];
    }
    signals.push(sig);
  }

  const all = sortSignals([...(mode === 'fill' && existing ? existing.signals : []), ...signals]);
  const day = {
    date,
    tradeDate,
    configVersion: config.version,
    computedAt: existing && mode === 'fill' ? existing.computedAt : now.toISOString(),
    ...(mode === 'fill' && existing ? { filledAt: now.toISOString() } : {}),
    historical: mode === 'historical',
    market: { state: m.state, flags: m.flags, reasons: m.reasons, ...market },
    sectors: sectorSummary(stocks, all),
    signals: all,
    excluded,
    replay: Object.fromEntries([...replayRates].map(([id, r]) => [id, r])),
    dataQuality: { missingSources: status.missing || [], notes, historyDays: { branches: branchHistory.length, stocks: stockHistory.length } },
  };
  await store.setJSON(keys.signals(date), day);

  const idx = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  idx.dates[date] = {
    ...idx.dates[date],
    signals: {
      computedAt: day.computedAt,
      count: all.length,
      s1: all.filter((s) => s.strategy === 'S1').length,
      s2: all.filter((s) => s.strategy === 'S2').length,
      backfilled: all.some((s) => s.backfilled),
      historical: day.historical,
    },
  };
  await store.setJSON(keys.index, idx);
  return { date, count: all.length, added: signals.length, s1: idx.dates[date].signals.s1, s2: idx.dates[date].signals.s2, ms: Date.now() - startedAt };
}
