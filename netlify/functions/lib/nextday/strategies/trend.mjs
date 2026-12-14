// netlify/functions/lib/nextday/strategies/trend.mjs
//
// M4 趨勢參考標籤（PLAN §3.6）：只顯示、不給進出場、不算命中率。
// - 偏多標籤：S3 投信認養、S4 籌碼集中、S5a 軋空、S5b 籌碼沉澱（進場條件）。
// - 轉弱標籤：過去 lookbackDays 個交易日內出現過某偏多標籤，今天符合它的出場條件。
// 全部是純函式；series 是單一股票依日期排序的精簡行情（最後一筆是 T 日）。
// 單位：volume、trustNet、foreignNet 為股；marginBal、shortBal 為張（交易所原始單位）。

const NAMES = { S3: '投信認養', S4: '籌碼集中', S5a: '軋空', S5b: '籌碼沉澱' };
const HORIZON = { S3: '5–20 日', S4: '5–20 日', S5a: '3–10 日', S5b: '3–10 日' };
export const LITE_FIELDS = ['close', 'high', 'low', 'volume', 'trustNet', 'foreignNet', 'marginBal', 'shortBal', 'changePct'];

const round2 = (v) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const ok = (...vs) => vs.every((v) => v !== null && v !== undefined && Number.isFinite(v));

/** stockDaily → 精簡格式 { fields, rows: { code: [...] } }（趨勢標籤需要 30 日歷史，讀完整 stocks 太慢）。 */
export function toLite(stocks) {
  const rows = {};
  for (const s of stocks) rows[s.code] = LITE_FIELDS.map((f) => s[f] ?? null);
  return { fields: LITE_FIELDS, rows };
}

/** 多日精簡資料 → Map(code → series)。liteDays: [{ date, lite }] 依日期排序。 */
export function seriesByCode(liteDays) {
  const map = new Map();
  for (const { date, lite } of liteDays) {
    if (!lite) continue;
    const idx = Object.fromEntries(lite.fields.map((f, i) => [f, i]));
    for (const [code, row] of Object.entries(lite.rows)) {
      const e = { date };
      for (const f of LITE_FIELDS) e[f] = idx[f] === undefined ? null : row[idx[f]];
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(e);
    }
  }
  return map;
}

/** 第 i 日（含）往前 n 日的平均收盤；資料不足回 null。 */
export function ma(series, i, n) {
  if (i + 1 < n) return null;
  const xs = series.slice(i + 1 - n, i + 1).map((d) => d.close);
  return ok(...xs) ? xs.reduce((a, b) => a + b, 0) / n : null;
}

const win = (series, i, n) => (i + 1 >= n ? series.slice(i + 1 - n, i + 1) : null);

// ---------- 偏多（進場條件） ----------

/** S3：投信連買 ≥N 日、N 日合計占成交量 ≥X%、收盤在上揚的 20 日線上；外資同買加註。 */
export function isS3(series, i, c) {
  const w = win(series, i, c.trustDays);
  const m = ma(series, i, c.maDays);
  const mPrev = ma(series, i - c.maRisingLookback, c.maDays);
  if (!w || m === null || mPrev === null || !w.every((d) => ok(d.trustNet, d.volume))) return null;
  const trust = w.reduce((s, d) => s + d.trustNet, 0);
  const vol = w.reduce((s, d) => s + d.volume, 0);
  const pct = vol ? (trust / vol) * 100 : 0;
  const hit = w.every((d) => d.trustNet > 0) && pct >= c.trustPctOfVolume && series[i].close > m && m > mPrev;
  if (!hit) return false;
  const foreign = w.every((d) => ok(d.foreignNet)) && w.reduce((s, d) => s + d.foreignNet, 0) > 0;
  return { reasons: [`投信連買 ${c.trustDays} 日，合計占成交量 ${round2(pct)}%`, '收盤在上揚的 20 日線上'], extra: foreign ? ['外資同買'] : [] };
}

/** 20 日內盤整（高低差 ≤ X%）或最近 N 日內剛突破前 20 日高點。 */
export function consolidatingOrBreakout(series, i, c) {
  const w = win(series, i, c.rangeDays);
  if (!w || !w.every((d) => ok(d.high, d.low))) return null;
  const hi = Math.max(...w.map((d) => d.high));
  const lo = Math.min(...w.map((d) => d.low));
  if (lo > 0 && ((hi - lo) / lo) * 100 <= c.rangeMaxPct) return '20 日盤整';
  for (let k = 0; k < c.breakoutWithinDays; k++) {
    const j = i - k;
    const prev = win(series, j - 1, c.rangeDays);
    if (prev && prev.every((d) => ok(d.high)) && ok(series[j].close) && series[j].close > Math.max(...prev.map((d) => d.high))) return '剛突破 20 日高點';
  }
  return false;
}

/** S4：5 日集中度 >X% 且 20 日 >Y%、盤整或剛突破。20 日尚未抓到時回 pending。 */
export function isS4(series, i, c, conc5, conc20) {
  if (conc5 === null || conc5 === undefined) return null;
  if (conc5 <= c.conc5MinPct) return false;
  const shape = consolidatingOrBreakout(series, i, c);
  if (shape === null) return null;
  if (!shape) return false;
  if (conc20 === null || conc20 === undefined) return { pending: true, reasons: [`5 日集中度 ${conc5}%`, shape], extra: ['20 日待補'] };
  if (conc20 <= c.conc20MinPct) return false;
  return { reasons: [`5 日集中度 ${conc5}%、20 日 ${conc20}%`, shape], extra: [] };
}

const ratio = (d) => (ok(d.shortBal, d.marginBal) && d.marginBal > 0 ? (d.shortBal / d.marginBal) * 100 : null);

/** S5a：券資比 ≥X%、融券增、最高價創 20 日高。 */
export function isS5a(series, i, c) {
  const w = win(series, i, c.highDays);
  const r = ratio(series[i]);
  if (!w || r === null || i < 1 || !ok(series[i - 1].shortBal) || !w.every((d) => ok(d.high))) return null;
  const hit = r >= c.shortMarginRatioPct && series[i].shortBal > series[i - 1].shortBal && series[i].high >= Math.max(...w.map((d) => d.high));
  return hit ? { reasons: [`券資比 ${round2(r)}%、融券增加`, '創 20 日新高'], extra: ['停券與回補日請自行確認'] } : false;
}

/** S5b：融資 N 日減 ≥X%、不再破低（今日低點高於前 M 日最低）、法人轉買（今日投信＋外資買超，前 K 日合計 ≤0）。 */
export function isS5b(series, i, c) {
  const back = i - c.marginDays;
  const prevLows = win(series, i - 1, c.noNewLowDays);
  const prevInst = win(series, i - 1, c.instTurnDays);
  const d = series[i];
  if (back < 0 || !prevLows || !prevInst || !ok(d.marginBal, series[back].marginBal, d.low, d.trustNet, d.foreignNet)) return null;
  if (!prevLows.every((x) => ok(x.low)) || !prevInst.every((x) => ok(x.trustNet, x.foreignNet)) || !series[back].marginBal) return null;
  const drop = ((series[back].marginBal - d.marginBal) / series[back].marginBal) * 100;
  const noNewLow = d.low > Math.min(...prevLows.map((x) => x.low));
  const instToday = d.trustNet + d.foreignNet;
  const instPrev = prevInst.reduce((s, x) => s + x.trustNet + x.foreignNet, 0);
  const hit = drop >= c.marginDropPct && noNewLow && instToday > 0 && instPrev <= 0;
  return hit ? { reasons: [`融資 ${c.marginDays} 日減 ${round2(drop)}%`, `未跌破前 ${c.noNewLowDays} 日低點`, '法人由賣轉買'], extra: [] } : false;
}

// ---------- 轉弱（出場條件） ----------

export function s3Exit(series, i, c) {
  const w = win(series, i, c.exitTrustSellDays);
  const m10 = ma(series, i, c.exitMaDays);
  const reasons = [];
  if (w && w.every((d) => ok(d.trustNet) && d.trustNet < 0)) reasons.push(`投信連賣 ${c.exitTrustSellDays} 日`);
  if (m10 !== null && ok(series[i].close) && series[i].close < m10) reasons.push(`跌破 ${c.exitMaDays} 日線`);
  return reasons;
}

/** S4 出場：5 日集中度轉負，或收盤跌破標籤出現前 20 日的最低點（盤整下緣）。 */
export function s4Exit(series, i, c, conc5, tagIndex) {
  const reasons = [];
  if (conc5 !== null && conc5 !== undefined && conc5 < 0) reasons.push('5 日集中度轉負');
  const w = tagIndex !== null ? win(series, tagIndex, c.rangeDays) : null;
  if (w && w.every((d) => ok(d.low)) && ok(series[i].close) && series[i].close < Math.min(...w.map((d) => d.low))) reasons.push('跌破盤整下緣');
  return reasons;
}

/** S5a 出場：券資比較標籤後高點下降 ≥X 個百分點，且爆量（≥ 20 日均量 Y 倍）不漲。 */
export function s5aExit(series, i, c, tagIndex) {
  if (tagIndex === null) return [];
  const peak = Math.max(...series.slice(tagIndex, i + 1).map(ratio).filter((v) => v !== null));
  const r = ratio(series[i]);
  const w = win(series, i - 1, c.highDays);
  if (r === null || !Number.isFinite(peak) || !w || !w.every((d) => ok(d.volume))) return [];
  const avgVol = w.reduce((s, d) => s + d.volume, 0) / w.length;
  const burst = ok(series[i].volume, series[i].changePct) && series[i].volume >= avgVol * c.exitVolumeMultiple && series[i].changePct <= 0;
  return peak - r >= c.exitRatioDropPts && burst ? [`券資比由 ${round2(peak)}% 降到 ${round2(r)}%`, '爆量不漲'] : [];
}

/** S5b 出場：收盤跌破標籤出現前 N 日的最低點（前低）。 */
export function s5bExit(series, i, c, tagIndex) {
  const w = tagIndex !== null ? win(series, tagIndex - 1, c.noNewLowDays) : null;
  if (!w || !w.every((d) => ok(d.low)) || !ok(series[i].close)) return [];
  const low = Math.min(...w.map((d) => d.low));
  return series[i].close < low ? [`跌破前低 ${low}`] : [];
}

const tag = (id, direction, reasons, extra = []) => ({ id, name: NAMES[id], direction, horizon: HORIZON[id], reasons, flags: extra });

/**
 * 單檔的趨勢參考標籤。
 * @param {object} p { series, conc5, conc20, pastS4Dates: string[]（過去訊號曾標 S4 的日期） }
 * @param {object} c config.trend
 * @returns {Array<{id,name,direction:'bullish'|'weakening',horizon,reasons,flags}>}
 */
export function trendTags({ series, conc5 = null, conc20 = null, pastS4Dates = [] }, c) {
  const i = series.length - 1;
  if (i < 0) return [];
  const out = [];
  const checks = { S3: (j) => isS3(series, j, c.s3), S5a: (j) => isS5a(series, j, c.s5a), S5b: (j) => isS5b(series, j, c.s5b) };

  for (const [id, fn] of Object.entries(checks)) {
    const today = fn(i);
    if (today) {
      out.push(tag(id, 'bullish', today.reasons, today.extra));
      continue;
    }
    // 過去 lookbackDays 日內最近一次出現的位置
    let tagIndex = null;
    for (let j = i - 1; j >= Math.max(0, i - c.lookbackDays); j--) {
      if (fn(j)) {
        tagIndex = j;
        break;
      }
    }
    if (tagIndex === null) continue;
    const reasons = id === 'S3' ? s3Exit(series, i, c.s3) : id === 'S5a' ? s5aExit(series, i, c.s5a, tagIndex) : s5bExit(series, i, c.s5b, tagIndex);
    if (reasons.length) out.push(tag(id, 'weakening', reasons, [`${series[tagIndex].date} 曾標${NAMES[id]}`]));
  }

  const s4 = isS4(series, i, c.s4, conc5, conc20);
  if (s4) out.push(tag('S4', 'bullish', s4.reasons, s4.extra));
  else {
    const since = series.slice(Math.max(0, i - c.lookbackDays), i).map((d) => d.date);
    const last = pastS4Dates.filter((d) => since.includes(d)).sort().at(-1);
    if (last) {
      const reasons = s4Exit(series, i, c.s4, conc5, series.findIndex((d) => d.date === last));
      if (reasons.length) out.push(tag('S4', 'weakening', reasons, [`${last} 曾標籌碼集中`]));
    }
  }
  return out;
}

/** 標籤後 N 日報酬（收盤對收盤，%，未扣成本）。series 需包含 T 日之後的資料。 */
export function forwardReturns(series, date, horizons) {
  const i = series.findIndex((d) => d.date === date);
  if (i < 0 || !ok(series[i].close) || !series[i].close) return null;
  return Object.fromEntries(
    horizons.map((h) => {
      const f = series[i + h];
      return [`r${h}`, f && ok(f.close) ? round2(((f.close - series[i].close) / series[i].close) * 100) : null];
    }),
  );
}
