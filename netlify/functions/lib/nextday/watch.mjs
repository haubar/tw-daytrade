// netlify/functions/lib/nextday/watch.mjs
//
// 自選股白話分析（2026-12-16 克拉克要求：主畫面自選股要讓股市小白看得懂）。
// 用隔日沖模組每天收集的全市場資料（stocks／lite／branches／signals），對任一檔股票產出：
// 今天表現、量能、趨勢（5／20 日線）、籌碼（外資、投信、融資融券）、觀察分點、隔天當沖、
// 趨勢參考標籤、警示，以及白話重點（points）、一句話結論（summary）、清單用標籤（badges）。
// analyzeStock 是純函式；loadWatchAnalysis 負責讀 Blobs，結果快取在 watch/{date}/{code}.json（不寫訊號）。

import { keys } from './store.mjs';
import { loadLite, nextTradingDate, tradingDatesUpTo } from './score.mjs';
import { marketState } from './strategies/market.mjs';
import { scoreRisk } from './strategies/scoring.mjs';
import { disposedOn } from './strategies/signals.mjs';
import { ma, seriesByCode, trendTags } from './strategies/trend.mjs';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const r1 = (v) => (isNum(v) ? Math.round(v * 10) / 10 : null);
const r2 = (v) => (isNum(v) ? Math.round(v * 100) / 100 : null);
const int = (v) => Math.round(v).toLocaleString('en-US');
const lots = (shares) => (isNum(shares) ? Math.round(shares / 1000) : null);
const price = (v) => (isNum(v) ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—');
/** 張數白話：≥1 萬張寫「X.X 萬張」 */
const lotsText = (n) => (Math.abs(n) >= 10000 ? `${(Math.abs(n) / 10000).toFixed(1)} 萬張` : `${int(Math.abs(n))} 張`);
/** 金額（仟元）→ 億／萬 */
const amtText = (k) => (Math.abs(k) >= 100000 ? `${(Math.abs(k) / 100000).toFixed(2)} 億` : `${int(Math.abs(k) / 10)} 萬`);

export const MARKET_LABEL = { bullish: '偏多', neutral: '中性', bearish: '偏空' };

/** 白話分析的計算版本。分析內容或格式改了就加一（也會讓 watch/{date}/{code}.json 快取失效）。 */
export const WATCH_VERSION = 'watch.v2';
/** ATR 參考停損停利（從 sss 收進來）：停損＝收盤 − 1.5×ATR14、停利＝收盤 + 3×ATR14，風險報酬 1：2。 */
export const ATR_FORMULA_VERSION = 'atr14-1.5x-3x.v1';
const ATR_DAYS = 14;
const ATR_STOP_MULT = 1.5;
const ATR_TARGET_MULT = 3;

/**
 * ATR14（平均真實波動幅度）：最近 14 天「真實波動」的平均。
 * 真實波動＝max(最高−最低, |最高−前一天收盤|, |最低−前一天收盤|)。
 * 需要 15 天完整的最高、最低、收盤；缺任何一天就回 null（不拿殘缺資料硬算）。
 */
export function atr(series, days = ATR_DAYS) {
  if (series.length < days + 1) return null;
  const xs = series.slice(-(days + 1));
  const ranges = [];
  for (let k = 1; k < xs.length; k++) {
    const { high, low, close } = xs[k];
    const prev = xs[k - 1].close;
    if (![high, low, close, prev].every(isNum)) return null;
    ranges.push(Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev)));
  }
  return ranges.reduce((a, b) => a + b, 0) / ranges.length;
}

/** ATR 參考停損停利。資料不足回 { available: false, reason }，不猜價格。 */
export function atrPlan(series, close) {
  const base = { formulaVersion: ATR_FORMULA_VERSION, days: ATR_DAYS, stopMultiple: ATR_STOP_MULT, targetMultiple: ATR_TARGET_MULT, priceBasis: '未還原收盤價' };
  const value = atr(series);
  if (!isNum(value) || !isNum(close) || close <= 0) {
    return { ...base, available: false, reason: `需要最近 ${ATR_DAYS + 1} 個交易日完整的最高、最低、收盤價，目前資料不足，不提供參考價。` };
  }
  const stop = close - ATR_STOP_MULT * value;
  const target = close + ATR_TARGET_MULT * value;
  return {
    ...base,
    available: true,
    atr14: r2(value),
    atrPct: r1((value / close) * 100),
    reference: close,
    stopLoss: stop > 0 ? r2(stop) : null,
    takeProfit: r2(target),
    riskPerShare: r2(ATR_STOP_MULT * value),
    rewardPerShare: r2(ATR_TARGET_MULT * value),
    riskReward: ATR_TARGET_MULT / ATR_STOP_MULT,
  };
}
const POSITION = { full: '全倉', half: '半倉', none: '不做' };
const RISK = { low: '低', medium: '中', high: '高' };

/** 連買／連賣天數：正數＝連買、負數＝連賣，0＝今天沒買賣；今天沒資料回 null。 */
export function streak(values) {
  const xs = values.filter((v) => v !== undefined);
  const last = xs.at(-1);
  if (!isNum(last)) return null;
  if (last === 0) return 0;
  const sign = Math.sign(last);
  let n = 0;
  for (let i = xs.length - 1; i >= 0 && isNum(xs[i]) && Math.sign(xs[i]) === sign; i--) n++;
  return sign * n;
}

const volumeLabel = (ratio) => (!isNum(ratio) ? null : ratio >= 2 ? '爆量' : ratio >= 1.3 ? '量增' : ratio < 0.6 ? '量縮' : '正常');

/** 分點淨買賣的文字：張數／金額，缺的一項用收盤價換算標「約」。 */
export function branchLabel(row, close) {
  const a = isNum(row.netAmtK) ? Math.abs(row.netAmtK) : null;
  const l = isNum(row.netLots) ? Math.abs(row.netLots) : null;
  const px = isNum(close) && close > 0 ? close : null;
  const lt = l !== null ? `${int(l)} 張` : a !== null && px ? `約 ${int(a / px)} 張` : null;
  const at = a !== null ? amtText(a) : l !== null && px ? `約 ${amtText(l * px)}` : null;
  return [lt, at].filter(Boolean).join('／') || null;
}

/**
 * 單檔分析（純函式）。
 * @param {object} p
 * @param {object} p.stock      T 日 stockDaily
 * @param {Array}  p.series     lite 序列（依日期排序，最後一筆為 T 日）
 * @param {Array}  p.branchRows T 日觀察分點對這檔的進出
 * @param {object|null} p.signal T 日隔日沖訊號（不在清單為 null）
 * @param {object} p.market     { state }
 * @param {string} p.tradeDate  T+1
 * @param {object} config       config/nextday.json
 */
export function analyzeStock({ stock, series, branchRows = [], signal = null, market = {}, tradeDate }, config) {
  const i = series.length - 1;
  const close = stock.close;
  const chg = stock.changePct;
  const points = [];
  const add = (topic, tone, text, short = null, weight = 1) => points.push({ topic, tone, text, short, weight });

  // ---------- 今天表現、量能 ----------
  const volLots = lots(stock.volume);
  const prev5 = series.slice(Math.max(0, i - 5), i).map((d) => lots(d.volume)).filter(isNum);
  const avg5 = prev5.length >= 3 ? prev5.reduce((a, b) => a + b, 0) / prev5.length : null;
  const ratio = isNum(volLots) && avg5 ? volLots / avg5 : null;
  const vLabel = volumeLabel(ratio);
  if (vLabel && isNum(chg)) {
    const base = `成交 ${lotsText(volLots)}，是前 5 天平均的 ${ratio.toFixed(1)} 倍（${vLabel}）`;
    if (vLabel === '爆量' && chg > 0) add('量能', 'good', `${base}。爆量上漲，買盤積極。`, '爆量上漲');
    else if (vLabel === '爆量' && chg < 0) add('量能', 'bad', `${base}。爆量下跌，可能有人在大量賣出。`, '爆量下跌');
    else if (vLabel === '量縮') add('量能', 'info', `${base}。量縮代表買賣雙方都在觀望。`);
    else add('量能', 'info', `${base}。`);
  }

  // ---------- 趨勢（5／20 日線） ----------
  const ma5 = i >= 0 ? ma(series, i, 5) : null;
  const ma20 = i >= 0 ? ma(series, i, 20) : null;
  const ma20Prev = i >= 5 ? ma(series, i - 5, 20) : null;
  const above5 = isNum(ma5) && isNum(close) ? close >= ma5 : null;
  const above20 = isNum(ma20) && isNum(close) ? close >= ma20 : null;
  const ma20Rising = isNum(ma20) && isNum(ma20Prev) ? ma20 > ma20Prev : null;
  let trend = { label: '資料不足，還看不出趨勢', tone: 'neutral' };
  if (above20 !== null) {
    if (above20 && ma20Rising) trend = { label: '多頭：站在往上走的月線之上', tone: 'good' };
    else if (above20) trend = { label: '在月線之上，但月線還沒往上走', tone: 'neutral' };
    else if (ma20Rising) trend = { label: '跌破往上走的月線，要留意轉弱', tone: 'bad' };
    else trend = { label: '空頭：在往下走的月線之下', tone: 'bad' };
    const m20 = ` 20 日均線（月線）${price(r2(ma20))} 元`;
    if (trend.tone === 'good') add('趨勢', 'good', `收盤 ${price(close)} 元在${m20}之上，而且月線往上走，中期趨勢偏多。`, '站上月線', 2);
    else if (trend.tone === 'bad') add('趨勢', 'bad', `收盤 ${price(close)} 元在${m20}之下，中期趨勢偏弱。`, '月線之下', 2);
    else add('趨勢', 'info', `收盤 ${price(close)} 元在${m20}之上，但月線還沒往上走，趨勢還不明確。`);
  }
  if (above5 !== null) {
    const m5 = ` 5 日均線 ${price(r2(ma5))} 元`;
    if (above5) add('趨勢', 'good', `站在${m5}之上，短線偏強。`, '短線偏強');
    else add('趨勢', 'bad', `跌破${m5}，短線轉弱。`, '短線轉弱');
  }

  // ---------- 籌碼 ----------
  const last5 = series.slice(Math.max(0, i - 4), i + 1);
  const sum5 = (f) => (last5.length && last5.every((d) => isNum(d[f])) ? lots(last5.reduce((a, d) => a + d[f], 0)) : null);
  const foreign5 = sum5('foreignNet');
  const trust5 = sum5('trustNet');
  const fStreak = streak(series.map((d) => d.foreignNet));
  const tStreak = streak(series.map((d) => d.trustNet));
  const MEANING = {
    外資: { buy: '外資資金大，持續買進通常會推升股價，是偏多的訊號。', sell: '外資持續賣出，股價容易被壓著，要小心。' },
    投信: { buy: '投信（基金）連續買進，常代表正在建立部位，是偏多的訊號。', sell: '投信（基金）持續賣出，可能在調節持股，要小心。' },
  };
  const inst = (who, s, total) => {
    if (s === null) return;
    const totalText = isNum(total) && total !== 0 ? `，近 5 天合計${total > 0 ? '買超' : '賣超'} ${lotsText(total)}` : '';
    if (s >= 3) add('籌碼', 'good', `${who}連續買超 ${s} 天${totalText}。${MEANING[who].buy}`, `${who}連買 ${s} 天`, 2);
    else if (s <= -3) add('籌碼', 'bad', `${who}連續賣超 ${-s} 天${totalText}。${MEANING[who].sell}`, `${who}連賣 ${-s} 天`, 2);
    else if (isNum(total) && total !== 0) add('籌碼', 'info', `${who}今天${s > 0 ? '買超' : s < 0 ? '賣超' : '沒有買賣'}${totalText}。`);
  };
  inst('外資', fStreak, foreign5);
  inst('投信', tStreak, trust5);

  const marginChange = isNum(stock.marginBal) && isNum(stock.marginPrevBal) ? stock.marginBal - stock.marginPrevBal : null;
  const m5ago = series.length >= 6 ? series[i - 5]?.marginBal : null;
  const margin5dPct = isNum(stock.marginBal) && isNum(m5ago) && m5ago > 0 ? r1(((stock.marginBal - m5ago) / m5ago) * 100) : null;
  if (isNum(marginChange) && marginChange !== 0 && isNum(chg)) {
    const base = `融資（散戶借錢買）今天${marginChange > 0 ? '增加' : '減少'} ${int(Math.abs(marginChange))} 張${isNum(margin5dPct) ? `，5 天${margin5dPct >= 0 ? '增加' : '減少'} ${Math.abs(margin5dPct)}%` : ''}`;
    // 今天與 5 日同方向、5 日變動 ≥5% 才下判斷
    if (marginChange > 0 && chg < 0 && isNum(margin5dPct) && margin5dPct >= 5) add('籌碼', 'bad', `${base}。股價跌、融資卻增加，代表散戶在接，籌碼變亂。`, '散戶融資接刀');
    else if (marginChange < 0 && chg > 0 && isNum(margin5dPct) && margin5dPct <= -5) add('籌碼', 'good', `${base}。股價漲、融資減少，籌碼變乾淨。`, '融資退場');
    else add('籌碼', 'info', `${base}。`);
  }
  const shortRatioPct = isNum(stock.shortBal) && isNum(stock.marginBal) && stock.marginBal > 0 ? r1((stock.shortBal / stock.marginBal) * 100) : null;
  if (isNum(shortRatioPct) && shortRatioPct >= 30) {
    add('籌碼', 'info', `券資比 ${shortRatioPct}%（放空的張數 ÷ 融資張數），放空的人很多；股價若往上，可能出現軋空（放空的人被迫買回）。`);
  }

  // ---------- 觀察分點 ----------
  const branches = branchRows
    .map((r) => {
      const v = isNum(r.netAmtK) ? r.netAmtK : r.netLots;
      return isNum(v) && v !== 0 ? { name: r.branchName, verb: v > 0 ? '買' : '賣', label: branchLabel(r, close), _v: v } : null;
    })
    .filter(Boolean)
    .sort((a, b) => Math.abs(b._v) - Math.abs(a._v))
    .map(({ _v, ...b }) => b);
  if (branches.length) {
    const buys = branches.filter((b) => b.verb === '買');
    const txt = branches.slice(0, 3).map((b) => `${b.name} ${b.verb} ${b.label}`).join('、');
    const tail = buys.length
      ? `其中買進的${buys.map((b) => b.name).join('、')}習慣隔天就賣出，明天開盤後可能有賣壓。`
      : '今天都是賣出，隔日沖的賣壓已經先出來了。';
    add('分點', buys.length ? 'warn' : 'info', `今天觀察中的隔日沖分點有進出：${txt}。${tail}`, null, 0);
  }

  // ---------- 隔天當沖 ----------
  let nextday;
  if (signal) {
    nextday = {
      inList: true, strategy: signal.strategy, label: signal.label, position: signal.position,
      riskScore: signal.risk, riskLevel: signal.riskLevel,
      riskReasons: (signal.factors?.risk || []).filter((f) => !f.missing && f.score > 0 && f.max > 0 && f.score / f.max >= 0.5).map((f) => f.label),
    };
    const pos = POSITION[signal.position] ?? '—';
    add('當沖', signal.position === 'none' ? 'warn' : 'info', `在明天（${tradeDate}）的隔日沖清單：${signal.label}・建議${pos}。詳細進出場價位請看隔日沖頁。`, null, 0);
  } else {
    const hist = series.slice(-5).map((d, k, arr) => ({
      ...d, prevClose: k > 0 ? arr[k - 1].close : (series[series.length - 6]?.close ?? null),
      dayTradeShares: null, value: null, attention: null,
    }));
    hist[hist.length - 1] = stock;
    const r = scoreRisk({ history: hist.length ? hist : [stock], side: 'long', marketState: market.state ?? null }, config.risk);
    const reasons = r.factors.filter((f) => !f.missing && f.score > 0 && f.max > 0 && f.score / f.max >= 0.5).map((f) => f.label);
    nextday = { inList: false, strategy: null, label: null, position: null, riskScore: r.score, riskLevel: r.level, riskReasons: reasons };
    if (r.level) {
      const why = reasons.length ? `（主因：${reasons.join('、')}）` : '';
      add('當沖', r.level === 'high' ? 'warn' : 'info', `不在明天的隔日沖清單。如果要當沖，風險${RISK[r.level]}${why}。`, null, 0);
    }
  }

  // ---------- 趨勢參考標籤 ----------
  const tags = signal ? signal.trendTags || [] : trendTags({ series, conc5: null }, config.trend);
  for (const t of tags) {
    if (t.direction === 'bullish') add('趨勢', 'good', `參考標籤「${t.name}」：${t.reasons.join('、')}（參考期間 ${t.horizon}，只供參考）。`, t.name, 1);
    else add('趨勢', 'bad', `「${t.name}」轉弱：${t.reasons.join('、')}。原本偏多的理由可能不成立了。`, `${t.name}轉弱`, 1);
  }

  // ---------- 警示 ----------
  const warnings = [];
  if (stock.attention) warnings.push({ text: '注意股', hint: '交易所公布的注意股票，代表最近漲跌或成交量異常，波動可能很大。' });
  const disposed = tradeDate ? disposedOn(stock, tradeDate) : null;
  if (disposed) warnings.push({ text: '處置股', hint: `明天（${tradeDate}）在處置期間：交易受限（例如要先付款、分盤撮合），流動性變差。` });
  if (stock.dayTradeEligible === false) warnings.push({ text: '不能當沖', hint: '這檔不在可以當沖的名單裡，買了當天不能賣掉。' });
  if (stock.suspendShortFirst) warnings.push({ text: '暫停先賣後買', hint: '明天不能先賣後買（當沖放空）。' });
  if (config.pool?.maxClose && isNum(close) && close >= config.pool.maxClose) warnings.push({ text: '千金股', hint: `股價 ${price(close)} 元，一張就要上百萬，隔日沖清單不列。` });
  for (const w of warnings) add('警示', 'warn', `${w.text}：${w.hint}`, w.text, 0);
  // 注意／處置來源失敗時是 null：要講「不知道」，不能當成「沒有」。
  const riskData = {
    attention: typeof stock.attention === 'boolean' ? stock.attention : null,
    disposal: disposed === null ? null : Boolean(disposed),
  };
  const riskUnknown = [riskData.attention === null ? '注意股' : null, riskData.disposal === null ? '處置股' : null].filter(Boolean);
  if (riskUnknown.length) {
    add('警示', 'info', `${riskUnknown.join('、')}資料今天沒抓到，狀態未知（不代表沒有）；交易前請到證交所或櫃買中心網站確認。`, null, 0);
  }

  // ---------- ATR 參考停損停利（只是參考，不是建議） ----------
  const plan = atrPlan(series, close);
  if (plan.available) {
    const notes = [];
    if (market.state === 'bearish') notes.push('大盤偏空');
    if (warnings.some((w) => w.text === '處置股' || w.text === '注意股')) notes.push('注意／處置股波動常比平常大，ATR 可能低估');
    plan.note = notes.length ? notes.join('；') : null;
  }

  // ---------- 結論 ----------
  const good = points.filter((p) => p.tone === 'good');
  const bad = points.filter((p) => p.tone === 'bad');
  const g = good.reduce((s, p) => s + p.weight, 0);
  const b = bad.reduce((s, p) => s + p.weight, 0);
  const why = (ps) => ps.sort((x, y) => y.weight - x.weight).slice(0, 3).map((p) => p.short).filter(Boolean).join('、');
  let summary;
  if (g - b >= 2) summary = { tone: 'good', text: `偏強：${why(good)}。` };
  else if (b - g >= 2) summary = { tone: 'bad', text: `偏弱：${why(bad)}，先觀望比較安全。` };
  else summary = { tone: 'neutral', text: `多空互見${good.length || bad.length ? `：${[why(good), why(bad)].filter(Boolean).join('；')}` : ''}，方向還不明確。` };
  if (market.state === 'bearish') summary.text += '大盤偏空，短線操作要保守。';
  if (warnings.length) summary.text += `注意：${warnings.map((w) => w.text).join('、')}。`;

  // ---------- 清單用標籤（最多 3 個） ----------
  const badges = [
    ...warnings.map((w) => ({ tone: 'warn', text: w.text })),
    ...(signal ? [{ tone: 'info', text: `隔日沖：${signal.label}` }] : []),
    ...[...good, ...bad].sort((x, y) => y.weight - x.weight).filter((p) => p.short).map((p) => ({ tone: p.tone, text: p.short })),
  ].slice(0, 3);

  // ---------- 資料狀態（每個結論都要能回答：用哪天的資料、哪一版算法、缺了什麼） ----------
  const unknowns = [
    ...riskUnknown.map((t) => `${t}資料`),
    vLabel === null ? '量能（缺成交量或前 5 天資料）' : null,
    above20 === null ? '月線（不足 20 天）' : null,
    fStreak === null ? '外資買賣超' : null,
    tStreak === null ? '投信買賣超' : null,
    !isNum(stock.marginBal) ? '融資餘額' : null,
    stock.dayTradeEligible === null || stock.dayTradeEligible === undefined ? '能不能當沖' : null,
    plan.available ? null : 'ATR 參考價（資料不足）',
  ].filter(Boolean);
  const dataStatus = {
    asOf: stock.date ?? series.at(-1)?.date ?? null,
    analysisVersion: WATCH_VERSION,
    configVersion: config.version ?? null,
    priceBasis: '未還原收盤價（除權息當天均線、ATR 可能失真）',
    historyDays: series.length,
    quality: unknowns.length === 0 ? 'complete' : 'partial',
    unknowns,
  };

  return {
    code: stock.code, name: stock.name, market: stock.market, industry: stock.industry ?? null, found: true,
    price: { close, changePct: chg, open: stock.open, high: stock.high, low: stock.low },
    volume: { lots: volLots, avg5Lots: isNum(avg5) ? Math.round(avg5) : null, ratio: r2(ratio), label: vLabel },
    trend: { ma5: r2(ma5), ma20: r2(ma20), above5, above20, ma20Rising, label: trend.label, tone: trend.tone },
    chips: { foreign5Lots: foreign5, trust5Lots: trust5, foreignStreak: fStreak, trustStreak: tStreak, marginChangeLots: marginChange, margin5dPct, shortRatioPct },
    branches,
    nextday,
    trendTags: tags,
    warnings,
    riskData,
    atrPlan: plan,
    dataStatus,
    points: points.map(({ topic, tone, text }) => ({ topic, tone, text })),
    summary,
    badges,
  };
}

/** 讀 Blobs，分析多檔。codes 最多 30 檔。 */
export async function loadWatchAnalysis(codes, { store, config }) {
  const index = (await store.get(keys.index, { type: 'json' })) || { dates: {} };
  const date = Object.entries(index.dates).filter(([, v]) => v.tradingDay === true).map(([d]) => d).sort().at(-1);
  if (!date) return { date: null, tradeDate: null, market: { state: null, label: '未知', reasons: [] }, items: [] };
  const tradeDate = nextTradingDate(date, index);
  const [stocks, branches, marketDay, signalsDay] = await Promise.all([
    store.get(keys.stocks(date), { type: 'json' }),
    store.get(keys.branches(date), { type: 'json' }),
    store.get(keys.market(date), { type: 'json' }),
    store.get(keys.signals(date), { type: 'json' }),
  ]);
  // 快取：同一資料日、同一版訊號與設定，算過的就直接用（讀 31 天歷史較慢）
  const stamp = [index.dates[date]?.updatedAt, signalsDay?.filledAt ?? signalsDay?.computedAt, config.version, WATCH_VERSION].join('|');
  const cached = await Promise.all(codes.map((c) => store.get(keys.watch(date, c), { type: 'json' })));
  const fresh = cached.map((c) => (c?.stamp === stamp ? c.item : null));
  const byCode = new Map((stocks || []).map((s) => [s.code, s]));
  const m = signalsDay?.market?.state ? { state: signalsDay.market.state, reasons: signalsDay.market.reasons || [] } : marketState(marketDay, config.marketFilter);
  const market = { state: m.state ?? null, label: MARKET_LABEL[m.state] ?? '未知', reasons: m.reasons || [] };
  if (fresh.every(Boolean)) return { date, tradeDate, market, items: fresh };
  const liteDates = tradingDatesUpTo(index, date).slice(-config.trend.historyDays);
  const liteDays = await loadLite(store, liteDates, date, stocks || []);
  const seriesMap = seriesByCode(liteDays);
  const sigByCode = new Map((signalsDay?.signals || []).map((s) => [s.code, s]));

  const items = codes.map((code, k) => {
    if (fresh[k]) return fresh[k];
    const stock = byCode.get(code);
    if (!stock) return { code, found: false, reason: `${date} 沒有這檔的行情（可能是 ETF、權證或剛上市）` };
    return analyzeStock(
      {
        stock,
        series: seriesMap.get(code) || [],
        branchRows: (branches || []).filter((r) => r.code === code),
        signal: sigByCode.get(code) ?? null,
        market: m,
        tradeDate,
      },
      config,
    );
  });
  await Promise.all(items.map((item, k) => (fresh[k] || !item.found ? null : store.setJSON(keys.watch(date, item.code), { stamp, item }))));
  return { date, tradeDate, market, items };
}
