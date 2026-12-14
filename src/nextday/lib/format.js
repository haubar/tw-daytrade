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
export const INFO_FLAGS = new Set(['更新']);

export function flagTone(flag) {
  if (INFO_FLAGS.has(flag)) return 'info';
  if (DATA_FLAGS.has(flag)) return 'data';
  return 'risk';
}

/** 旗標的白話說明（滑鼠移上去或旁邊顯示）。沒有說明的旗標回 null。 */
export const FLAG_HINTS = {
  試行門檻: '放空門檻試行中，樣本還少，請保守看待（倒貨壓力 60–69 分，原本要 70 分以上）。',
  樣本不足: '紀錄還太少，數字可能只是運氣。',
  資料不足: '有部分資料沒抓到，分數可能偏低或偏高。',
  補算: '18:45 之後才出現的候選股（20:45 或 22:45 加入）。',
  更新: '18:45 時資料不足，20:45 補齊資料後重算過，以最新內容為準。',
  注意股: '被交易所列為注意股，波動可能特別大。',
  暫停先賣後買: '這檔暫停先賣後買，當天不能用當沖放空。',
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
