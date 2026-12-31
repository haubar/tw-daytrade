// netlify/functions/lib/surge/scan.mjs
//
// 飆股頁（波段）：用每日精簡行情（nextday 的 day/{date}/lite.json）找三種條件，並追蹤之後的表現。
// 全部是純函式。價格先用 changePct 連乘還原權息（a／ah／al），均線、突破、報酬都用還原價算，
// 畫面顯示的收盤價與出場線則換回當天的原始價位。
// 單位：volume、trustNet、foreignNet 為股。

const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round2 = (v) => (v === null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
const fin = (v) => typeof v === 'number' && Number.isFinite(v);

/** 普通股（排除 ETF、權證等）。 */
export const isCommonStock = (code) => /^[1-9]\d{3}$/.test(code);

/**
 * liteDays: [{ date, lite: { fields, rows } }]（依日期排序）→ Map(code → series)。
 * series 每筆：{ date, close, high, low, volume, trustNet, foreignNet, changePct, a, ah, al }。
 */
export function buildSeries(liteDays) {
  const map = new Map();
  for (const { date, lite } of liteDays) {
    if (!lite?.rows) continue;
    const ix = Object.fromEntries(lite.fields.map((f, i) => [f, i]));
    const get = (row, f) => (ix[f] === undefined ? null : row[ix[f]]);
    for (const [code, row] of Object.entries(lite.rows)) {
      if (!isCommonStock(code)) continue;
      const close = get(row, 'close');
      if (!(close > 0)) continue;
      const e = { date, close, high: get(row, 'high'), low: get(row, 'low'), volume: get(row, 'volume'), trustNet: get(row, 'trustNet'), foreignNet: get(row, 'foreignNet'), changePct: get(row, 'changePct') };
      if (!map.has(code)) map.set(code, []);
      map.get(code).push(e);
    }
  }
  for (const s of map.values()) adjust(s);
  return map;
}

/** 還原權息：漲跌幅合理（±10.5% 內）就用 changePct，否則用原始收盤比。 */
function adjust(s) {
  for (let i = 0; i < s.length; i++) {
    let a = s[i].close;
    if (i > 0) {
      const c = s[i].changePct;
      const r = fin(c) && Math.abs(c) <= 10.5 ? 1 + c / 100 : s[i].close / s[i - 1].close;
      a = s[i - 1].a * r;
    }
    const f = a / s[i].close;
    s[i].a = a;
    s[i].ah = fin(s[i].high) && s[i].high > 0 ? s[i].high * f : a;
    s[i].al = fin(s[i].low) && s[i].low > 0 ? s[i].low * f : a;
  }
}

export const ma = (s, i, n) => (i + 1 < n || i >= s.length ? null : avg(s.slice(i + 1 - n, i + 1).map((d) => d.a)));
const volAvg = (s, end, n) => (end + 1 < n ? null : avg(s.slice(end + 1 - n, end + 1).map((d) => d.volume || 0)));
const streak = (s, i, n, f) => i + 1 >= n && s.slice(i + 1 - n, i + 1).every((d) => fin(d[f]) && d[f] > 0);
const sumOf = (s, i, n, f) => s.slice(Math.max(0, i + 1 - n), i + 1).reduce((t, d) => t + (fin(d[f]) ? d[f] : 0), 0);

/**
 * 第 i 天的條件判斷。資料不足（未滿 60 日）或成交量不夠回 null。
 * @returns {null|{ conditions: string[], m: object }}
 */
export function evaluate(s, i, c) {
  const [n5, n10, n20, n60] = c.trend.ma;
  if (i < n60 || i < c.breakout.days) return null;
  const d = s[i];
  const v20 = volAvg(s, i - 1, c.liquidity.avgDays);
  if (!v20 || v20 < c.liquidity.minAvgVolume || !(d.volume >= c.liquidity.minVolume)) return null;
  const m = { m5: ma(s, i, n5), m10: ma(s, i, n10), m20: ma(s, i, n20), m60: ma(s, i, n60) };
  const hi = Math.max(...s.slice(i - c.breakout.days, i).map((x) => x.ah));
  const trend = m.m5 > m.m10 && m.m10 > m.m20 && m.m20 > m.m60 && d.a > m.m5;
  const breakout = trend && d.a > hi && d.volume >= c.breakout.volumeMultiple * v20 && d.changePct > 0;
  const trust = streak(s, i, c.inst.days, 'trustNet');
  const foreign = streak(s, i, c.inst.days, 'foreignNet');
  const lu = c.limitUp;
  const limitUps = s.slice(Math.max(0, i + 1 - lu.days), i + 1).filter((x) => x.changePct >= lu.minPct).length;
  const limitUp = d.changePct >= lu.minPct && limitUps >= lu.count && m.m5 > m.m10 && m.m10 > m.m20;
  const conditions = [];
  if (limitUp) conditions.push('limitUp');
  if (breakout && (trust || foreign)) conditions.push('breakoutInst');
  if (breakout) conditions.push('breakout');
  return { conditions, m: { ...m, v20, hi20: hi, trust, foreign, limitUps } };
}

/** 收盤跌破 N 日線出場的那一條價位（換回當天原始價位）。 */
const toRaw = (s, i, adjPrice) => (adjPrice === null ? null : (adjPrice * s[i].close) / s[i].a);

/**
 * 某一天的清單。
 * @param {Map} seriesMap buildSeries 的結果（需含 date 往前至少 70 個交易日）
 * @param {string} date
 * @param {Map<string,{name,market}>} names
 * @param {object} c config/surge.json
 * @param {Map<string,{attention:boolean|null, disposal:{from,to}|null}>} [flags] 注意股／處置股（沒給就不標）
 */
export function scanDay(seriesMap, date, names, c, flags = null) {
  const order = Object.fromEntries(c.conditions.map((x) => [x.id, x.no]));
  const picks = [];
  for (const [code, s] of seriesMap) {
    const i = s.findIndex((d) => d.date === date);
    if (i < 0) continue;
    const ev = evaluate(s, i, c);
    if (!ev || !ev.conditions.length) continue;
    // 前 9 天內出現過同一個條件就不算「新出現」
    const seen = new Set();
    for (let k = 1; k < c.limitUp.days && i - k >= 0; k++) for (const id of evaluate(s, i - k, c)?.conditions || []) seen.add(id);
    const d = s[i];
    const exitLine = round2(toRaw(s, i, ev.m.m10)); // 10 日線（卡片上「離 10 日線」，用來分組；欄位名沿用舊名）
    const info = names.get(code) || {};
    picks.push({
      code,
      name: info.name ?? null,
      market: info.market ?? null,
      close: d.close,
      changePct: d.changePct,
      volume: d.volume,
      volRatio: round2(d.volume / ev.m.v20),
      conditions: ev.conditions,
      newConditions: ev.conditions.filter((id) => !seen.has(id)),
      limitUps10: ev.m.limitUps,
      inst: ev.m.trust && ev.m.foreign ? 'both' : ev.m.trust ? 'trust' : ev.m.foreign ? 'foreign' : null,
      trustNet3: Math.round(sumOf(s, i, c.inst.days, 'trustNet') / 1000),
      foreignNet3: Math.round(sumOf(s, i, c.inst.days, 'foreignNet') / 1000),
      high20: round2(toRaw(s, i, ev.m.hi20)),
      ma: Object.fromEntries(['m5', 'm10', 'm20', 'm60'].map((k) => [k, round2(toRaw(s, i, ev.m[k]))])),
      exitLine,
      exitGapPct: exitLine ? round2(((d.close - exitLine) / d.close) * 100) : null,
      ...(flags ? { attention: flags.get(code)?.attention ?? null, disposal: flags.get(code)?.disposal ?? null } : {}),
    });
  }
  picks.sort((x, y) => Math.min(...x.conditions.map((id) => order[id])) - Math.min(...y.conditions.map((id) => order[id])) || y.volRatio - x.volRatio);
  const counts = Object.fromEntries(c.conditions.map((x) => [x.id, picks.filter((p) => p.conditions.includes(x.id)).length]));
  return { date, version: c.version, count: picks.length, counts, picks };
}

/** 收盤鎖漲停（漲幅夠大且收在最高價）：收盤排隊買不到。 */
export const lockedLimitUp = (d, minPct = 9.4) => fin(d?.changePct) && d.changePct >= minPct && fin(d.high) && d.close >= d.high;

/**
 * 訊號之後的表現（跟回測同一套規則）：隔天收盤買進（鎖漲停買不到就放棄），買進後第 holdDays 個交易日收盤賣；
 * 期間任一天收盤比買進價跌 stopPct% 以上就當天收盤賣。報酬扣成本。
 * @returns {{ status:'waiting'|'missed'|'holding'|'exited', exitReason:'time'|'stop'|null, entryDate, entryPrice, exitDate, returnPct, maxPct, days, lastDate }}
 */
export function follow(s, date, c) {
  const i = s.findIndex((d) => d.date === date);
  const E = i + 1;
  const empty = { exitReason: null, entryDate: null, entryPrice: null, exitDate: null, returnPct: null, maxPct: null, days: 0 };
  if (i < 0 || E >= s.length) return { status: 'waiting', ...empty, lastDate: s.at(-1)?.date ?? null };
  const { holdDays, stopPct, costPct, lockedMinPct } = c.exit;
  if (lockedLimitUp(s[E], lockedMinPct)) return { status: 'missed', ...empty, lastDate: s[E].date };
  let end = s.length - 1;
  let reason = null;
  for (let j = E + 1; j <= E + holdDays && j < s.length; j++) {
    if ((s[j].a / s[E].a - 1) * 100 <= -stopPct) { end = j; reason = 'stop'; break; }
    if (j === E + holdDays) { end = j; reason = 'time'; break; }
  }
  const ret = (s[end].a / s[E].a - 1) * 100 - costPct;
  const maxHigh = end > E ? Math.max(...s.slice(E + 1, end + 1).map((d) => d.ah)) : s[E].a;
  return {
    status: reason ? 'exited' : 'holding',
    exitReason: reason,
    entryDate: s[E].date,
    entryPrice: s[E].close,
    exitDate: reason ? s[end].date : null,
    returnPct: round2(ret),
    maxPct: round2((maxHigh / s[E].a - 1) * 100),
    days: end - E,
    lastDate: s[end].date,
  };
}

/**
 * 最近 N 個訊號日的清單之後怎麼樣。
 * @param {Array} dayDocs scanDay 的結果（依日期排序）
 */
export function buildTrack(dayDocs, seriesMap, c) {
  const rows = [];
  for (const doc of dayDocs) {
    for (const p of doc.picks) {
      if (!p.newConditions?.length) continue; // 跟回測一樣：同一條件 10 天內只算第一次
      const s = seriesMap.get(p.code);
      if (!s) continue;
      rows.push({ date: doc.date, code: p.code, name: p.name, conditions: p.newConditions, signalClose: p.close, ...follow(s, doc.date, c) });
    }
  }
  const done = rows.filter((r) => r.status === 'exited');
  return {
    from: dayDocs[0]?.date ?? null,
    to: dayDocs.at(-1)?.date ?? null,
    summary: Object.fromEntries(
      c.conditions.map((x) => {
        const z = done.filter((r) => r.conditions.includes(x.id));
        return [x.id, { missed: rows.filter((r) => r.status === 'missed' && r.conditions.includes(x.id)).length, exited: z.length, avg: z.length ? round2(avg(z.map((r) => r.returnPct))) : null, winRate: z.length ? round2((z.filter((r) => r.returnPct > 0).length / z.length) * 100) : null }];
      }),
    ),
    rows: rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
  };
}

/**
 * stockDaily（nextday 的 day/{date}/stocks.json）→ Map(code → { attention, disposal })。
 * disposal 取當天正在處置的那一段；沒有就取最近一段即將開始的；都沒有是 null。
 */
export function flagsFromStocks(stocks, date) {
  const map = new Map();
  for (const s of stocks || []) {
    const list = Array.isArray(s.disposal) ? [...s.disposal].sort((a, b) => (a.from < b.from ? -1 : 1)) : [];
    const disposal = list.find((d) => d.from <= date && date <= d.to) ?? list.find((d) => d.from > date) ?? null;
    map.set(s.code, { attention: s.attention ?? null, disposal: disposal ? { from: disposal.from, to: disposal.to } : null });
  }
  return map;
}
