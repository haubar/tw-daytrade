// src/nextday/lib/format.js
// 清單頁的數字與標籤格式化（純函式，node --test 測試）。
// 缺值一律顯示「—」，不當 0。

export const MISSING = '—';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** 分數 0–100，小數 1 位。 */
export function fmtScore(v) {
  return isNum(v) ? v.toFixed(1) : MISSING;
}

/** 百分比（輸入已是百分比數值，例如 0.79 → "+0.79%"）。 */
export function fmtPct(v, { digits = 2, sign = true } = {}) {
  if (!isNum(v)) return MISSING;
  const s = v.toFixed(digits);
  return `${sign && v > 0 ? '+' : ''}${s}%`;
}

/** 比率（0–1）→ 百分比字串，例如 0.72 → "72%"。 */
export function fmtRate(v, digits = 0) {
  return isNum(v) ? `${(v * 100).toFixed(digits)}%` : MISSING;
}

/** 整數加千分位；sign=true 時正數加 "+"。 */
export function fmtInt(v, { sign = false } = {}) {
  if (!isNum(v)) return MISSING;
  const s = Math.round(v).toLocaleString('en-US');
  return sign && v > 0 ? `+${s}` : s;
}

/** 價格：去掉多餘的 0，最多 2 位小數。 */
export function fmtPrice(v) {
  if (!isNum(v)) return MISSING;
  return v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}

/** 金額（仟元）→ 億／萬。100,000 仟元 = 1 億。 */
export function fmtAmtK(k, { sign = false } = {}) {
  if (!isNum(k)) return MISSING;
  const abs = Math.abs(k);
  const pre = k < 0 ? '−' : sign && k > 0 ? '+' : '';
  if (abs >= 100000) return `${pre}${(abs / 100000).toFixed(2)} 億`;
  return `${pre}${Math.round(abs / 10).toLocaleString('en-US')} 萬`;
}

/** 漲跌方向，用來決定顏色（台股：漲紅跌綠）。 */
export function changeTone(v) {
  if (!isNum(v) || v === 0) return 'flat';
  return v > 0 ? 'up' : 'down';
}

export const MARKET_STATE = {
  bullish: { label: '偏多', tone: 'up' },
  neutral: { label: '中性', tone: 'flat' },
  bearish: { label: '偏空', tone: 'down' },
};

export function marketStateLabel(state) {
  return MARKET_STATE[state]?.label ?? '未知';
}

export const RISK_LEVEL = { low: '低', medium: '中', high: '高' };

export function riskLabel(level) {
  return RISK_LEVEL[level] ?? '未知';
}

// 與名詞解釋「部位建議」、報表「依部位建議」用同一組詞
export const POSITION = { full: '全倉', half: '半倉', none: '不做' };

export function positionLabel(p) {
  return POSITION[p] ?? '未知';
}

/** 因子得分欄：缺值顯示「缺」；滿分 0（不適用於此方向）顯示「不計」。 */
export function fmtFactorScore(f) {
  if (f && f.max === 0) return '不計';
  if (!f || f.missing || !isNum(f.score)) return `缺 / ${isNum(f?.max) ? f.max : MISSING}`;
  return `${Number.isInteger(f.score) ? f.score : f.score.toFixed(1)} / ${f.max}`;
}

/** 開盤區間 [-1, 3] → "−1% ～ +3%"。 */
export function fmtRange(r) {
  if (!Array.isArray(r) || r.length !== 2 || !r.every(isNum)) return MISSING;
  const one = (v) => (v > 0 ? `+${v}%` : v < 0 ? `−${Math.abs(v)}%` : '0%');
  return `${one(r[0])} ～ ${one(r[1])}`;
}

/** 這些 flags 代表資料品質問題，畫面上用警示色。 */
export const DATA_FLAGS = new Set(['資料不足', '樣本不足', '補算']);

/** 純資訊、不代表風險或資料問題的旗標。 */
export const INFO_FLAGS = new Set(['更新', '只看放空']);

export function flagTone(flag) {
  if (INFO_FLAGS.has(flag)) return 'info';
  if (DATA_FLAGS.has(flag)) return 'data';
  return 'risk';
}

/** 旗標的白話說明（滑鼠移上去或旁邊顯示）。沒有說明的旗標回 null。 */
export const FLAG_HINTS = {
  試行門檻: '放空門檻試行中，樣本還少，請保守看待（倒貨壓力 50–69 分，原本要 70 分以上）。',
  只看放空: '當天漲 3%～6%（不到做多要的 6%），這種股票只列放空：倒貨壓力 ≥ 50、承接力 < 50 才會出現。',
  樣本不足: '紀錄還太少，數字可能只是運氣。',
  資料不足: '有部分資料沒抓到，分數可能偏低或偏高。',
  補算: '18:45 之後才出現的候選股（20:45 或 22:45 加入）。',
  更新: '18:45 時資料不足，20:45 補齊資料後重算過，以最新內容為準。',
  注意股: '被交易所列為注意股，波動可能特別大。',
  暫停先賣後買: '這檔暫停先賣後買，當天不能用當沖放空。',
  自選試算: '這檔不在清單上，是用同一套條件自己算的預測；5 日籌碼集中度沒有抓，算缺值。',
};

export function flagHint(flag) {
  return FLAG_HINTS[flag] ?? null;
}

/** 主要風險因子：有得分的前 n 項（依得分占滿分比例，再依得分），回傳 label。 */
export function topRiskFactors(factors, n = 2) {
  return (factors ?? [])
    .filter((x) => !x.missing && isNum(x.score) && x.score > 0 && isNum(x.max) && x.max > 0)
    .sort((a, b) => b.score / b.max - a.score / a.max || b.score - a.score)
    .slice(0, n)
    .map((x) => x.label);
}

/** ISO 時間 → 台北時間 "MM-DD HH:mm"。 */
/** ISO 時間 → 台北時間「HH:mm」（卡片上的「更新 20:45」用）。 */
export function fmtTaipeiClock(iso) {
  const s = fmtTaipeiTime(iso);
  return s === MISSING ? MISSING : s.slice(6);
}

export function fmtTaipeiTime(iso) {
  if (!iso) return MISSING;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return MISSING;
  const t = new Date(d.getTime() + 8 * 3600 * 1000).toISOString();
  return `${t.slice(5, 10)} ${t.slice(11, 16)}`;
}

/**
 * 分數塊的好壞：'good'（藍）、'warn'（黃）、'danger'（紅）；門檻不足時回 null（不上色）。
 * 門檻沿用設定檔，不寫死：
 * - 承接力：≥ labels.supportHigh 為好，否則 warn（設定檔只有一個承接門檻，所以沒有 danger）。
 * - 倒貨壓力：< labels.s2PressureMin 為好，< labels.pressureHigh 為 warn，以上為 danger。
 * - 當沖風險：直接用訊號的 riskLevel（後端依 config.risk.levels 算出）。
 */
export function scoreTone(kind, value, { labels, riskLevel } = {}) {
  if (kind === 'risk') return { low: 'good', medium: 'warn', high: 'danger' }[riskLevel] ?? null;
  if (!isNum(value) || !labels) return null;
  if (kind === 'support') return isNum(labels.supportHigh) ? (value >= labels.supportHigh ? 'good' : 'warn') : null;
  if (kind === 'pressure') {
    const high = labels.pressureHigh;
    const mid = labels.s2PressureMin ?? high;
    if (!isNum(high) || !isNum(mid)) return null;
    if (value >= high) return 'danger';
    return value >= mid ? 'warn' : 'good';
  }
  return null;
}

/** 策略圖示（primeicons）：S1 向上、S2 向下，其他沒有。 */
export const STRATEGY_ICON = { S1: 'pi pi-arrow-up', S2: 'pi pi-arrow-down' };

/** 部位 Tag：全倉 info＋勾、半倉 warn＋實心圓、不做 secondary＋禁止。全倉不用綠色，避免被看成「跌」。 */
export const POSITION_TAG = {
  full: { severity: 'info', icon: 'pi pi-check' },
  half: { severity: 'warn', icon: 'pi pi-circle-fill' },
  none: { severity: 'secondary', icon: 'pi pi-ban' },
};

// ---------- 價格換算（給小白看：百分比直接換成「幾元」） ----------

/** 台股升降單位（與後端 strategies/util.mjs 相同）。 */
export function tickSize(price) {
  if (price < 10) return 0.01;
  if (price < 50) return 0.05;
  if (price < 100) return 0.1;
  if (price < 500) return 0.5;
  if (price < 1000) return 1;
  return 5;
}

/** 價格取到有效價位：dir='down' 往下、'up' 往上。 */
export function roundTick(price, dir = 'down') {
  if (!isNum(price) || price <= 0) return null;
  const tick = tickSize(price);
  const steps = Math.round((price / tick) * 1e6) / 1e6;
  const n = dir === 'up' ? Math.ceil(steps) : Math.floor(steps);
  return Math.round(n * tick * 100) / 100;
}

/** 以 close 為基準的漲停價（隔天的漲停價）。 */
export const nextLimitUp = (close) => (isNum(close) ? roundTick(close * 1.1, 'down') : null);

/**
 * 進場條件換成實際價格（以 T 日收盤為基準）。
 * @returns {{ side, openLo, openHi, skipAbove, limitUp, stopPct, stopExample:{entry,stop}|null } | null}
 */
export function entryPrices(signal) {
  const e = signal?.entry;
  const close = signal?.close;
  if (!e || !isNum(close)) return null;
  const at = (pct, dir) => roundTick(close * (1 + pct / 100), dir);
  const range = Array.isArray(e.openRangePct) && e.openRangePct.every(isNum) ? e.openRangePct : null;
  const m = String(e.stopLoss ?? '').match(/虧\s*(\d+(?:\.\d+)?)\s*%/);
  const stopPct = m ? Number(m[1]) : null;
  const short = e.side === 'short';
  return {
    side: e.side,
    openLo: range ? at(range[0], 'up') : null,
    openHi: range ? at(range[1], 'down') : null,
    skipAbove: isNum(e.skipIfOpenAbovePct) ? at(e.skipIfOpenAbovePct, 'down') : null,
    limitUp: nextLimitUp(close),
    stopPct,
    // 舉例：用收盤價進場，虧 stopPct% 的價位。取「先碰到的那一檔」比較保守：做多往上取、放空往下取
    stopExample: stopPct === null ? null : { entry: close, stop: roundTick(close * (1 + (short ? stopPct : -stopPct) / 100), short ? 'down' : 'up') },
  };
}

/**
 * 因子表的重點：得分達滿分一半以上（且 > 0）為「主因」，0 分為「沒影響」。
 * @returns {'key'|'zero'|null}
 */
export function factorEmphasis(f) {
  if (!f || f.missing || !isNum(f.score) || !isNum(f.max) || f.max <= 0) return null;
  if (f.score <= 0) return 'zero';
  return f.score / f.max >= 0.5 ? 'key' : null;
}

/** 主因（依得分占比由大到小）的 label。 */
export function keyFactors(factors) {
  return (factors ?? [])
    .filter((f) => factorEmphasis(f) === 'key')
    .sort((a, b) => b.score / b.max - a.score / a.max || b.score - a.score)
    .map((f) => f.label);
}

/**
 * 放空條件逐項對照，白話一行（卡片「為什麼列放空」）。設定檔還沒載入回空字串。
 * 條件：隔日沖分點大買、當天漲 ≥ pool.s2MinChangePct、倒貨壓力 ≥ labels.s2PressureMin、承接力 < labels.supportHigh。
 */
export function shortRuleText(signal, config) {
  const pool = config?.pool;
  const labels = config?.labels;
  if (!pool || !labels || !signal) return '';
  const minChg = pool.s2MinChangePct ?? pool.minChangePct;
  const pMin = labels.s2PressureMin ?? labels.pressureHigh;
  const n = (v) => (isNum(v) ? (Math.round(v * 10) / 10).toString() : '—');
  return [
    '隔日沖分點大買',
    `當天漲幅 ≥ ${minChg}%（這檔 ${fmtPct(signal.changePct)}）`,
    `倒貨壓力 ≥ ${pMin}（這檔 ${n(signal.pressure)}）`,
    `承接力 < ${labels.supportHigh}（這檔 ${n(signal.support)}）`,
  ].join('、') + '，四項都符合。';
}
