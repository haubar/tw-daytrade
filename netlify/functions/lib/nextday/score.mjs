// netlify/functions/lib/nextday/score.mjs
//
// M2 計分：讀 M1 收集的資料 → 候選池 → 壓力／承接／風險 → 訊號 → 寫 day/{date}/signals.json。
//
// 寫入規則（PLAN §4）：
// - mode 'initial'（18:45）：當天還沒有 signals.json 才寫；已存在就不動。
// - mode 'fill'（20:45、22:45）：沒有 signals.json 就整份計算（標示補算）；已存在則
//   ① 加入新出現的候選股（標示「補算」）；② 重算先前標「資料不足」的訊號（標示「更新」）；
//   資料齊全的原有訊號不改（2026-12-15 克拉克決定：只補算不完整的）。
// - mode 'historical'（本機重建歷史）：一律重算覆寫，day 層級標 historical: true。
// - 只讀 T 日（含）以前的資料，不會用到未來資料。

import { keys } from './store.mjs';
import { fetchZcoTotals, takeBackupHosts } from './sources/fubon.mjs';
import { computeReplayRates } from './strategies/replay.mjs';
import { loadSupplement, supplementLookup } from './gapfill.mjs';
import { marketState } from './strategies/market.mjs';
import { scorePressure } from './strategies/scoring.mjs';
import { buildSignal, selectPool, sortSignals } from './strategies/signals.mjs';
import { seriesByCode, toLite, trendTags } from './strategies/trend.mjs';
import { buildCodeToSectors, DEFAULT_SECTORS } from '../sector-classification.mjs';
import { formatTaiwanIsoDate, getNextTradingDay } from '../trading-day.mjs';

const sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * T 日之後的下一個交易日。索引裡已收集、標成非交易日的日期（颱風假、假日表漏列的補假）一律跳過；
 * 其餘靠交易日曆判斷。2026-12-27：只靠手動假日表時，2/11、4/02、7/09、9/24、10/22 的隔天被算成休市日，結果一直算不出來。
 * @param {string} date
 * @param {object} [index] nextday 索引
 */
export function nextTradingDate(date, index) {
  const closed = new Set(Object.entries(index?.dates || {}).filter(([, v]) => v?.tradingDay === false).map(([d]) => d));
  return formatTaiwanIsoDate(getNextTradingDay(new Date(`${date}T12:00:00+08:00`), closed));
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
 * N 日集中度：(前 15 大買超 − 前 15 大賣超) ÷ N 日成交量。結果快取在 part/zco{N}-{code}.json。
 */
async function concentrationN({ store, date, code, n, datesN, volLotsN, fetchImpl, cfg, deadline }) {
  const cacheKey = keys.part(date, `zco${n}-${code}`);
  const cached = await store.get(cacheKey, { type: 'json' });
  if (cached) return cached;
  if (datesN.length < n || volLotsN === null || !volLotsN) return { pct: null, error: `${n} 日成交量資料不足` };
  if (deadline && Date.now() > deadline) return { pct: null, error: '超過時限，未抓取' };
  try {
    const t = await fetchZcoTotals(code, datesN[0], date, { fetchImpl, timeoutMs: cfg.timeoutMs ?? 8000 });
    const value = { pct: round2(((t.buyLots - t.sellLots) / volLotsN) * 100), buyLots: t.buyLots, sellLots: t.sellLots, [`volLots${n}`]: volLotsN };
    await store.setJSON(cacheKey, value);
    return value;
  } catch (err) {
    return { pct: null, error: String(err?.message || err) };
  }
}

/** 精簡行情：缺 lite 時由 stocks 轉換並補寫（舊資料自動補齊）。 */
export async function loadLite(store, dates, date, stocks) {
  return Promise.all(
    dates.map(async (d) => {
      if (d === date) return { date: d, lite: toLite(stocks) };
      let lite = await store.get(keys.lite(d), { type: 'json' });
      if (!lite) {
        const st = await store.get(keys.stocks(d), { type: 'json' });
        if (st) {
          lite = toLite(st);
          await store.setJSON(keys.lite(d), lite);
        }
      }
      return { date: d, lite };
    }),
  );
}

/** 過去訊號中標過 S4 偏多的日期：Map(code → [date])。 */
async function pastS4(store, dates) {
  const map = new Map();
  const days = await Promise.all(dates.map((d) => store.get(keys.signals(d), { type: 'json' })));
  for (const day of days.filter(Boolean)) {
    for (const s of day.signals) {
      if ((s.trendTags || []).some((t) => t.id === 'S4' && t.direction === 'bullish')) map.set(s.code, [...(map.get(s.code) || []), day.date]);
    }
  }
  return map;
}

export async function scoreDay(date, { store, config, fetchImpl, mode = 'initial', now = new Date() }) {
  takeBackupHosts(); // 清掉之前留下的紀錄，下面只算這一天計分用到的備用站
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
  const notes = [];
  const tc = config.trend;
  const liteDates = tradeDates.slice(-tc.historyDays);
  const [liteDays, s4Past] = await Promise.all([
    loadLite(store, liteDates, date, stocks),
    pastS4(store, tradeDates.filter((d) => d < date).slice(-tc.lookbackDays)),
  ]);
  const seriesMap = seriesByCode(liteDays);
  const recent20 = tradeDates.slice(-20);
  // 趨勢標籤：S4 的 20 日集中度只在 5 日已達門檻時抓；18:45 不抓（標「20 日待補」），22:45 補算與歷史重建才抓
  const tagsFor = async (code, conc5) => {
    const series = seriesMap.get(code) || [];
    let conc20 = null;
    if (mode !== 'initial' && conc5 !== null && conc5 > tc.s4.conc5MinPct) {
      const w = series.slice(-20);
      const vol20 = w.length === 20 && w.every((d) => d.volume !== null) ? w.reduce((a, d) => a + d.volume / 1000, 0) : null;
      const r = await concentrationN({ store, date, code, n: 20, datesN: recent20, volLotsN: vol20, fetchImpl, cfg: config.score ?? {}, deadline });
      if (r.error) notes.push(`${code} 20 日集中度：${r.error}`);
      conc20 = r.pct;
    }
    return trendTags({ series, conc5, conc20, pastS4Dates: s4Past.get(code) || [] }, tc);
  };

  const replayRates = computeReplayRates(branchHistory, date, config.pressure.replay, supplementLookup(await loadSupplement(store)));
  const m = marketState(market, config.marketFilter);
  const tradeDate = nextTradingDate(date, index);
  const { pool, excluded } = selectPool({ stocks, branches, tradeDate }, config.pool);
  const sectorMap = buildCodeToSectors();
  const sectorName = new Map(DEFAULT_SECTORS.map((s) => [s.id, s.name]));

  const existingCodes = new Set((existing?.signals || []).map((s) => s.code));
  // 不完整：訊號本身標「資料不足」，或當時大盤資料不足（影響所有訊號）
  const marketIncomplete = (existing?.market?.flags || []).includes('資料不足');
  // 計分當時缺的來源現在補齊了（例如分點晚到）：原有訊號都是缺資料算的，整天全部重算
  const nowMissing = new Set(status.missing || []);
  const sourcesFilled = mode === 'fill' && (existing?.dataQuality?.missingSources || []).some((id) => !nowMissing.has(id));
  const incomplete = new Set((existing?.signals || []).filter((s) => marketIncomplete || sourcesFilled || s.flags.includes('資料不足')).map((s) => s.code));
  const targets = mode === 'fill' && existing && !sourcesFilled ? pool.filter((p) => !existingCodes.has(p.stock.code) || incomplete.has(p.stock.code)) : pool;

  // 只看放空的股票（漲 3%～6%）：倒貨壓力沒到放空門檻就不會是 S2，先跳過，省下抓集中度的時間
  const s2Min = config.labels.s2PressureMin ?? config.labels.pressureHigh;
  const scored = targets.filter((p) => !p.shortOnly || scorePressure({ stock: p.stock, branchRows: p.branchRows, replayRates }, config.pressure).score >= s2Min);
  const signals = [];
  for (const [i, p] of scored.entries()) {
    const hist = historyByCode.get(p.stock.code) || [p.stock];
    const vol5 = hist.length >= 5 && hist.every((h) => h.volume !== null) ? hist.reduce((s, h) => s + h.volume / 1000, 0) : null;
    if (i > 0) await sleep(config.score?.zcoPauseMs ?? 500);
    const conc = await concentrationN({
      store, date, code: p.stock.code, n: 5, datesN: recent5, volLotsN: vol5, fetchImpl, cfg: config.score ?? {}, deadline,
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
        shortOnly: p.shortOnly,
      },
      config,
    );
    // 只看放空的股票，算出來不是 S2 就不列
    if (p.shortOnly && sig.strategy !== 'S2') continue;
    sig.trendTags = await tagsFor(p.stock.code, conc.pct);
    if (mode === 'fill' && incomplete.has(p.stock.code)) {
      sig.updatedAt = now.toISOString();
      sig.flags = [...new Set([...sig.flags, '更新'])];
    } else if (mode === 'fill') {
      sig.backfilled = true;
      sig.flags = [...new Set([...sig.flags, '補算'])];
    }
    signals.push(sig);
  }

  // 補算時原有訊號不改，只更新趨勢參考標籤（補上 20 日集中度）
  const recomputed = new Set(signals.map((s) => s.code));
  // 全部重算時，重算後不再入選的舊訊號也拿掉（它們是缺資料時選出來的）
  const kept = mode === 'fill' && existing && !sourcesFilled ? existing.signals.filter((s) => !recomputed.has(s.code)) : [];
  for (const s of kept) {
    const cached = await store.get(keys.part(date, `zco5-${s.code}`), { type: 'json' });
    s.trendTags = await tagsFor(s.code, cached?.pct ?? null);
  }
  const all = sortSignals([...kept, ...signals]);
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
    dataQuality: { missingSources: status.missing || [], zcoBackupHosts: takeBackupHosts(), notes, historyDays: { branches: branchHistory.length, stocks: stockHistory.length, trend: liteDays.filter((d) => d.lite).length } },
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
      ...(day.dataQuality.zcoBackupHosts.length ? { zcoBackupHosts: day.dataQuality.zcoBackupHosts } : {}),
    },
  };
  await store.setJSON(keys.index, idx);
  return { date, count: all.length, added: signals.filter((s) => s.backfilled).length, updated: signals.filter((s) => s.updatedAt).length, s1: idx.dates[date].signals.s1, s2: idx.dates[date].signals.s2, ms: Date.now() - startedAt };
}
