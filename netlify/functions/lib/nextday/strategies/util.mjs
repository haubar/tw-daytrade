// netlify/functions/lib/nextday/strategies/util.mjs
// 計分共用工具。全部是純函式。

export const round1 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);

/** 線性給分：value ≤ zeroAt 得 0，≥ fullAt 得 max，中間線性。zeroAt > fullAt 時反向。 */
export function linear(value, zeroAt, fullAt, max) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const t = (value - zeroAt) / (fullAt - zeroAt);
  return Math.max(0, Math.min(1, t)) * max;
}

/** 台股升降單位（2026 年現行級距）。 */
export function tickSize(price) {
  if (price < 10) return 0.01;
  if (price < 50) return 0.05;
  if (price < 100) return 0.1;
  if (price < 500) return 0.5;
  if (price < 1000) return 1;
  return 5;
}

/** 漲停價：前收 × 1.1，依漲停價所在級距往下取到有效價位。 */
export function limitUpPrice(prevClose) {
  if (!prevClose || !Number.isFinite(prevClose)) return null;
  const raw = prevClose * 1.1;
  const tick = tickSize(raw);
  // 先乘再取整，避免浮點誤差（例如 64.6 × 1.1 = 71.06000000000001）
  const steps = Math.floor(Math.round((raw / tick) * 1e6) / 1e6);
  return Math.round(steps * tick * 100) / 100;
}

export function isLimitUp(stock) {
  const lu = limitUpPrice(stock?.prevClose);
  return lu !== null && stock.close !== null && stock.close >= lu;
}

/**
 * 把多個因子加總成 0–100：缺值因子不計，以有資料的滿分換算。
 * @param {Array<{score:number|null,max:number,missing:boolean}>} factors
 */
export function totalScore(factors) {
  const present = factors.filter((f) => !f.missing && f.score !== null);
  const maxSum = present.reduce((s, f) => s + f.max, 0);
  if (maxSum === 0) return { score: null, partial: true };
  const sum = present.reduce((s, f) => s + f.score, 0);
  return { score: round1((sum / maxSum) * 100), partial: present.length < factors.length };
}

export function factor(key, label, { value = null, display = null, score = null, max, missing = false, note = null }) {
  const isMissing = missing || score === null;
  return {
    key,
    label,
    value,
    display,
    score: isMissing ? null : round1(score),
    max,
    missing: isMissing,
    ...(note ? { note } : {}),
  };
}

export const pctText = (v, digits = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(digits)}%`);

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
