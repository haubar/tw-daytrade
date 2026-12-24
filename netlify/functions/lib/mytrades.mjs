// netlify/functions/lib/mytrades.mjs
//
// 我的交易比對（純函式）：只分析使用者這次貼上的成交資料，不保存（見 netlify/functions/my-trades.mjs）。
// 讀券商寄來的「成交回報」文字（常見格式：成交時間、委託單號、股號、股票名稱、類別、股數、單價、價金），
// 算出每天每檔的進出均價與損益，再跟前一晚的隔日沖清單比對。
// 手續費與稅是估算：手續費＝成交金額 × 0.1425% × 折扣（每天每檔每邊合計、無條件捨去、最低 20 元），
// 當沖證交稅 0.15%，非當沖賣出 0.3%。日對帳單的實際金額才準。

import { loadPredictContext, predictStock } from './nextday/predict.mjs';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (s) => Number(String(s).replace(/,/g, ''));

/** 成交回報文字 → 每筆成交。表頭、空行、看不懂的行會略過，回傳 { fills, skipped }。 */
export function parseFills(text) {
  const fills = [];
  const skipped = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('成交時間')) continue;
    // 欄位用 tab 或兩個以上空白分隔（從信件複製時常變成空白）
    const cols = line.split(/\t+|\s{2,}/).map((c) => c.trim()).filter(Boolean);
    const [time, orderNo, code, name, kind, shares, price, amount] = cols;
    const side = kind?.includes('買') ? 'buy' : kind?.includes('賣') ? 'sell' : null;
    if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(time ?? '') || !/^[0-9A-Z]{4,6}$/.test(code ?? '') || !side || !(num(shares) > 0) || !(num(price) > 0)) {
      skipped.push(line);
      continue;
    }
    fills.push({ time, orderNo, code, name, kind, side, shares: num(shares), price: num(price), amount: amount ? num(amount) : num(shares) * num(price) });
  }
  return { fills, skipped };
}

export const DEFAULT_COST = { feeRatePct: 0.1425, feeDiscount: 1, minFee: 20, dayTradeTaxPct: 0.15, sellTaxPct: 0.3 };

const fee = (amount, c) => (amount > 0 ? Math.max(c.minFee, Math.floor((amount * c.feeRatePct * c.feeDiscount) / 100)) : 0);

/**
 * 一天的成交 → 每檔一列。
 * 買賣股數相同才算當沖；不同時只算已平倉的部分，並標 openShares（還留著的股數，正＝多單、負＝空單）。
 */
export function summarizeDay(fills, cost = DEFAULT_COST) {
  const c = { ...DEFAULT_COST, ...cost };
  const byCode = new Map();
  for (const f of fills) {
    const g = byCode.get(f.code) ?? { code: f.code, name: f.name, buys: [], sells: [], firstTime: f.time, fills: [] };
    g.fills.push({ time: f.time, side: f.side, price: f.price, shares: f.shares });
    (f.side === 'buy' ? g.buys : g.sells).push(f);
    if (f.time < g.firstTime) g.firstTime = f.time;
    byCode.set(f.code, g);
  }
  return [...byCode.values()].map((g) => {
    const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
    const buyShares = sum(g.buys, 'shares');
    const sellShares = sum(g.sells, 'shares');
    const buyAmount = sum(g.buys, 'amount');
    const sellAmount = sum(g.sells, 'amount');
    const buyAvg = buyShares ? buyAmount / buyShares : null;
    const sellAvg = sellShares ? sellAmount / sellShares : null;
    const matched = Math.min(buyShares, sellShares);
    const dayTrade = matched > 0;
    // 先買後賣是做多、先賣後買是放空（看第一筆成交）
    const first = [...g.buys, ...g.sells].sort((a, b) => a.time.localeCompare(b.time))[0];
    const side = first?.side === 'sell' ? 'short' : 'long';
    let gross = null;
    let fees = null;
    let tax = null;
    let net = null;
    let netPct = null;
    if (dayTrade) {
      const mBuy = buyAvg * matched;
      const mSell = sellAvg * matched;
      gross = mSell - mBuy;
      fees = fee(mBuy, c) + fee(mSell, c);
      tax = Math.floor((mSell * c.dayTradeTaxPct) / 100);
      net = gross - fees - tax;
      netPct = (net / (side === 'short' ? mSell : mBuy)) * 100;
    }
    const times = [...g.buys, ...g.sells].map((x) => x.time).sort();
    const firstBuy = [...g.buys].sort((a, b) => a.time.localeCompare(b.time))[0] ?? null;
    return {
      code: g.code, name: g.name, side, fills: g.fills.sort((a, b) => a.time.localeCompare(b.time)), firstTime: times[0] ?? null, lastTime: times.at(-1) ?? null,
      firstBuyPrice: firstBuy?.price ?? null, minBuyPrice: g.buys.length ? Math.min(...g.buys.map((x) => x.price)) : null,
      buyCount: g.buys.length, sellCount: g.sells.length, buyShares, sellShares, buyAvg, sellAvg, buyAmount, sellAmount,
      dayTrade, openShares: buyShares - sellShares, gross, fees, tax, net, netPct,
    };
  });
}

/**
 * 跟前一晚的清單比對。signal：清單上這檔的訊號（沒有就是清單外）；系統結果用同一套 computeOutcome 算
 * （清單外的股票假設照做多規則，標 hypothetical）。
 */
export function compareWithList(row, { signal, next, computeOutcome, entryCfg, outcomeCfg }) {
  const onList = Boolean(signal);
  const base = onList ? signal : { code: row.code, name: row.name, strategy: row.side === 'short' ? 'S2' : 'S1', position: null };
  const sys = next ? computeOutcome(base, next, entryCfg, outcomeCfg) : null;
  return {
    onList,
    strategy: signal?.strategy ?? null,
    label: signal?.label ?? null,
    position: signal?.position ?? null,
    riskLevel: signal?.riskLevel ?? null,
    hypothetical: !onList,
    system: sys ? { entered: sys.entered, skipReason: sys.skipReason, stopped: sys.stopped, netPct: sys.netPct, open: sys.open, high: sys.high, low: sys.low, close: sys.close } : null,
  };
}

const toSec = (t) => (t ? t.split(':').map(Number).reduce((a, v, i) => a + v * [3600, 60, 1][i], 0) : null);

/**
 * 你的做法跟系統規則差在哪（只用日線，盤中順序不知道）：
 * - entryVsOpenPct：買進均價比開盤價好（負）或差（正）多少
 * - exitVsClosePct：賣出均價比收盤價好（正）或差（負）多少
 * - stopLine：系統停損價（開盤 −3%）；lowBreached：當天最低價有沒有跌破
 * - addedBelowStop：你有沒有在停損價以下還加碼買
 * - holdMinutes：第一筆到最後一筆成交
 */
export function diffWithSystem(row, next, stopPct = 3) {
  if (!next || row.side !== 'long' || !row.dayTrade) return null;
  const pct = (a, b) => (a / b - 1) * 100;
  const stopLine = next.open * (1 - stopPct / 100);
  return {
    entryVsOpenPct: pct(row.buyAvg, next.open),
    exitVsClosePct: pct(row.sellAvg, next.close),
    stopLine,
    lowBreached: next.low <= stopLine,
    addedBelowStop: row.minBuyPrice !== null && row.minBuyPrice <= stopLine,
    worstFromFirstBuyPct: row.firstBuyPrice ? pct(next.low, row.firstBuyPrice) : null,
    holdMinutes: row.firstTime && row.lastTime ? Math.round((toSec(row.lastTime) - toSec(row.firstTime)) / 60) : null,
  };
}

/** 全部日子的統計：清單內／清單外分開。 */
export function totals(rows) {
  const done = rows.filter((r) => r.net !== null);
  const pick = (xs) => ({
    count: xs.length,
    net: xs.reduce((s, r) => s + r.net, 0),
    wins: xs.filter((r) => r.net > 0).length,
    winRate: xs.length ? (xs.filter((r) => r.net > 0).length / xs.length) * 100 : null,
  });
  return { all: pick(done), onList: pick(done.filter((r) => r.compare?.onList)), offList: pick(done.filter((r) => !r.compare?.onList)) };
}

// ── 白話說明 ──

const p2 = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`);
const px = (v) => (v === null || v === undefined ? '—' : Number(v.toFixed(2)).toLocaleString('en-US'));
const POS = { full: '全倉', half: '半倉', none: '不做' };
const RISK = { low: '低', medium: '中', high: '高' };

/** 系統規則換成「用你同樣的金額」大約賺賠多少元。 */
export function systemYuan(row) {
  const s = row.compare?.system;
  if (!s?.entered || s.netPct === null || !row.dayTrade) return s && !s.entered ? 0 : null;
  return (s.netPct / 100) * row.buyAvg * Math.min(row.buyShares, row.sellShares);
}

const SIDE = { S1: '做多', S2: '放空', NONE: '不操作' };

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

/** 前一晚預測本身：判斷是什麼、沒進候選池的原因、方向對不對、開盤和你的買價落在預測區間的哪裡。 */
export function predictionSentences(row) {
  const out = [];
  const pr = row.prediction;
  const n = row.next;
  if (!pr?.available) return out;
  const sig = pr.signal;
  if (pr.computed) {
    const failed = pr.pool.checks.filter((x) => x.pass === false);
    if (pr.excluded) out.push(`沒上清單：被排除（${pr.excluded}）。`);
    else if (failed.length) out.push(`沒上清單：沒進候選池，因為 ${failed.map((x) => `${x.label}（${x.detail}）`).join('、')}。`);
    out.push(`用同一套條件自己算，前一晚對它的判斷是「${sig.label}」（${SIDE[sig.strategy]}），風險${RISK[sig.riskLevel] ?? '—'}，部位「${POS[sig.position] ?? '—'}」${positionReason(sig) ? `（${positionReason(sig)}）` : ''}。`);
  }
  if (n && isNum(n.open) && isNum(n.close)) {
    const o2c = (n.close / n.open - 1) * 100;
    const t = `${o2c > 0 ? '+' : o2c < 0 ? '−' : ''}${Math.abs(o2c).toFixed(2)}%`;
    if (sig.strategy === 'S1') out.push(`預測做多；當天開盤到收盤 ${t}，方向${o2c > 0 ? '對了' : '沒有對到'}。`);
    else if (sig.strategy === 'S2') out.push(`預測放空；當天開盤到收盤 ${t}，方向${o2c < 0 ? '對了' : '沒有對到'}。`);
    else out.push(`預測「${sig.label}」，系統不操作；當天開盤到收盤 ${t}。`);
  }
  const r = sig.entry?.openRangePct;
  if (Array.isArray(r) && n && isNum(n.prevClose)) {
    const lo = n.prevClose * (1 + r[0] / 100);
    const hi = n.prevClose * (1 + r[1] / 100);
    const inRange = n.open >= lo - 1e-9 && n.open <= hi + 1e-9;
    out.push(`預測的開盤進場區間 ${px(lo)}～${px(hi)}；實際開盤 ${px(n.open)}，${inRange ? '在區間內' : n.open > hi ? '開太高' : '開太低'}。`);
    const buys = (row.fills ?? []).filter((f) => f.side === 'buy');
    if (buys.length) {
      const k = buys.filter((f) => f.price >= lo - 1e-9 && f.price <= hi + 1e-9).length;
      out.push(`你的 ${buys.length} 筆買進，有 ${k} 筆的價格在這個區間內。`);
    }
  }
  return out;
}

/** 白話說明你的做法跟系統規則差在哪。 */
export function explain(row) {
  const out = [];
  const c = row.compare;
  if (c.onList) {
    out.push(`這檔在前一晚（${row.signalDate}）的清單上：${c.strategy === 'S2' ? '放空' : '做多'}、系統建議「${POS[c.position] ?? '—'}」、風險${RISK[c.riskLevel] ?? '—'}。`);
    if (c.position === 'none') out.push('系統原本建議這檔「不做」。');
  } else {
    out.push(`這檔不在前一晚（${row.signalDate ?? '—'}）的清單上，是清單外的交易；下面的「系統規則」是假設照做多規則算的。`);
  }
  out.push(...predictionSentences(row));
  const s = c.system;
  const d = row.diff;
  if (!s) out.push('讀不到這天的行情，無法比對。');
  else if (!s.entered) out.push(`照系統規則這天不會進場（${s.skipReason}）。`);
  else out.push(`照系統規則：開盤 ${px(s.open)} 買進${s.stopped ? `，盤中跌到 ${px(d?.stopLine)} 停損出場` : '，收盤賣出'}，扣成本後 ${p2(s.netPct)}。`);
  if (d) {
    out.push(`你的買進均價 ${px(row.buyAvg)}，比開盤價${d.entryVsOpenPct <= 0 ? '低' : '高'} ${Math.abs(d.entryVsOpenPct).toFixed(2)}%（${d.entryVsOpenPct <= 0 ? '買得比較便宜' : '買得比較貴'}）。`);
    out.push(
      Math.abs(d.exitVsClosePct) < 0.005
        ? `你的賣出均價 ${px(row.sellAvg)}，跟收盤價一樣。`
        : `你的賣出均價 ${px(row.sellAvg)}，比收盤價${d.exitVsClosePct > 0 ? '高' : '低'} ${Math.abs(d.exitVsClosePct).toFixed(2)}%。`,
    );
    if (d.addedBelowStop) out.push(`你在系統停損價（${px(d.stopLine)}）以下還加碼買進：這次有賺，但跌得更深時虧損會比停損大很多。`);
    else if (d.lowBreached) out.push(`當天最低價跌破系統停損價（${px(d.stopLine)}），系統會停損，你沒有。`);
    if (d.worstFromFirstBuyPct !== null) out.push(`從你第一筆買價算，當天最多曾經跌 ${Math.abs(Math.min(0, d.worstFromFirstBuyPct)).toFixed(2)}%。`);
    if (d.holdMinutes !== null) out.push(`第一筆到最後一筆成交約 ${d.holdMinutes} 分鐘（${row.firstTime}～${row.lastTime}）。`);
  }
  return out;
}


// ── 伺服器端分析（只讀 Blobs 的清單與行情，不寫入任何東西） ──

export const MAX_TEXT_LENGTH = 50_000;
export const HISTORY_DAYS = 60;

/** 這檔股票過去上清單的紀錄（最近 HISTORY_DAYS 個有結果的訊號日）。 */
export function stockHistory(code, outcomeDays) {
  const hits = [];
  for (const day of outcomeDays) {
    const o = (day?.outcomes ?? []).find((x) => x.code === code);
    if (o) hits.push({ date: day.date, tradeDate: day.tradeDate, strategy: o.strategy, position: o.position, entered: o.entered, netPct: o.netPct, stopped: o.stopped, skipReason: o.skipReason });
  }
  hits.sort((a, b) => b.date.localeCompare(a.date));
  const entered = hits.filter((h) => h.entered && h.netPct !== null);
  return {
    listed: hits.length,
    entered: entered.length,
    wins: entered.filter((h) => h.netPct > 0).length,
    avgNetPct: entered.length ? Math.round((entered.reduce((s, h) => s + h.netPct, 0) / entered.length) * 100) / 100 : null,
    recent: hits.slice(0, 5),
  };
}

/**
 * 分析一天的成交：跟前一晚清單、系統規則比較，再附後續參考（最新清單、這檔的歷史）。
 * @param {{ date: string, text: string, feeDiscount?: number }} input
 * @param {{ store, config, computeOutcome, keys }} deps
 */
/** 同一次分析裡，同一個 key 只讀一次（兩天的預測會共用 4 天的個股資料）。 */
export function memoStore(store) {
  const cache = new Map();
  return {
    get(key, opts) {
      const k = `${key}|${opts?.type ?? ''}`;
      if (!cache.has(k)) cache.set(k, store.get(key, opts));
      return cache.get(k);
    },
  };
}

export async function analyzeTrades({ date, text, feeDiscount }, { store, config, computeOutcome, keys }) {
  const cost = { ...DEFAULT_COST, ...(Number.isFinite(feeDiscount) && feeDiscount > 0 && feeDiscount <= 1 ? { feeDiscount } : {}) };
  const { fills, skipped } = parseFills(text);
  const base = { date, cost, historyDays: HISTORY_DAYS, skippedLines: skipped.length, rows: [], totals: totals([]) };
  if (!fills.length) return { ...base, error: '讀不到任何成交。請直接從成交回報複製「成交時間、委託單號、股號…」那幾欄貼上。' };

  store = memoStore(store);
  const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  const tradingDays = Object.entries(index.dates).filter(([, v]) => v.tradingDay).map(([d]) => d).sort();
  const signalDate = tradingDays.filter((d) => d < date).at(-1) ?? null;
  const outcomeDates = Object.entries(index.dates).filter(([, v]) => v.outcomes).map(([d]) => d).sort().slice(-HISTORY_DAYS);
  const dayRows = summarizeDay(fills, cost);
  const codes = dayRows.map((r) => r.code);

  const get = (k) => store.get(k, { type: 'json' });
  // 前一晚（signalDate 收盤後）的預測、交易當天（date 收盤後）對隔天的預測，用同一套資料讀法
  const [ctxPrev, ctxToday, ...outcomeDays] = await Promise.all([
    signalDate ? loadPredictContext(store, index, signalDate, codes) : null,
    loadPredictContext(store, index, date, codes),
    ...outcomeDates.map((d) => get(keys.outcomes(d))),
  ]);
  const listFound = Boolean(ctxPrev?.signalsDay && ctxPrev.signalsDay.tradeDate === date);
  const list = listFound ? ctxPrev.signalsDay.signals ?? [] : [];

  const rows = dayRows.map((row) => {
    const t = ctxToday?.stocks.get(row.code);
    const p = ctxPrev?.stocks.get(row.code);
    const next = t && p ? { prevClose: p.close, open: t.open, high: t.high, low: t.low, close: t.close } : null;
    const signal = list.find((s) => s.code === row.code) ?? null;
    const compare = compareWithList(row, { signal, next, computeOutcome, entryCfg: config.entry, outcomeCfg: config.outcome });
    const prediction = predictStock(row.code, ctxPrev, config);
    // 前一晚預測（清單上的或自選試算）在這天的結果，給卡片顯示「隔天」怎麼走
    const predictionOutcome = prediction?.signal && next ? computeOutcome(prediction.signal, next, config.entry, config.outcome) : null;
    const full = { ...row, date, signalDate, next, compare, prediction, diff: diffWithSystem(row, next, config.outcome.stopLossPct) };
    return {
      ...full,
      predictionOutcome,
      systemYuan: systemYuan(full),
      explain: explain(full),
      nextPrediction: predictStock(row.code, ctxToday, config),
      history: stockHistory(row.code, outcomeDays.filter(Boolean)),
    };
  });
  return {
    ...base,
    signalDate,
    listFound,
    listSize: list.length,
    marketMissing: !ctxToday,
    todayListReady: Boolean(ctxToday?.signalsDay),
    rows,
    totals: totals(rows),
    systemTotal: rows.reduce((s, r) => s + (r.systemYuan ?? 0), 0),
  };
}
