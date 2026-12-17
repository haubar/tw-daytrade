// src/nextday/lib/sort.js
// 策略分頁與排序（純函式）。規則見 docs/nextday/SIGNAL_SCHEMA.md「排序與顯示建議」：
// - 系統建議要做的排最前面：全倉 → 半倉 → 不做（2026-12-17 克拉克要求）
// - S1 依 support − risk、S2 依 pressure − risk、其他依 pressure，由高到低
// - riskLevel = high 一律排最後
// - 同分依股票代號，確保同輸入同結果

export const TABS = [
  { id: 'S1', label: 'S1 做多' },
  { id: 'S2', label: 'S2 放空' },
  { id: 'OTHER', label: '其他' },
];

export function tabOf(signal) {
  if (signal?.strategy === 'S1') return 'S1';
  if (signal?.strategy === 'S2') return 'S2';
  return 'OTHER';
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** 排序分數；缺值回 null（排在有分數的後面）。 */
export function sortScore(signal, tab = tabOf(signal)) {
  const risk = num(signal?.risk) ?? 0;
  if (tab === 'S1') {
    const s = num(signal?.support);
    return s === null ? null : s - risk;
  }
  if (tab === 'S2') {
    const p = num(signal?.pressure);
    return p === null ? null : p - risk;
  }
  return num(signal?.pressure);
}

export function isHighRisk(signal) {
  return signal?.riskLevel === 'high';
}

// 部位建議的排序：要做的在前；沒有部位資料的排在「不做」前面、和半倉之後
const POSITION_RANK = { full: 0, half: 1, none: 3 };
export function positionRank(signal) {
  return POSITION_RANK[signal?.position] ?? 2;
}

export function compareSignals(a, b, tab) {
  const pa = positionRank(a);
  const pb = positionRank(b);
  if (pa !== pb) return pa - pb;
  const ha = isHighRisk(a) ? 1 : 0;
  const hb = isHighRisk(b) ? 1 : 0;
  if (ha !== hb) return ha - hb;
  const sa = sortScore(a, tab);
  const sb = sortScore(b, tab);
  if (sa !== sb) {
    if (sa === null) return 1;
    if (sb === null) return -1;
    return sb - sa;
  }
  return String(a?.code ?? '').localeCompare(String(b?.code ?? ''));
}

/** 回傳新陣列，不改動輸入。 */
export function sortSignals(signals, tab) {
  return [...(signals ?? [])].sort((a, b) => compareSignals(a, b, tab));
}

/** 分到三個分頁並各自排序。 */
export function splitByTab(signals) {
  const out = { S1: [], S2: [], OTHER: [] };
  for (const s of signals ?? []) out[tabOf(s)].push(s);
  for (const k of Object.keys(out)) out[k] = sortSignals(out[k], k);
  return out;
}
