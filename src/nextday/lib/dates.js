// src/nextday/lib/dates.js
// 日期索引處理（純函式）。索引格式見 SIGNAL_SCHEMA：
// { dates: { [date]: { tradingDay, complete, ..., signals: null | { computedAt, count, s1, s2, backfilled } } } }
// signals 為 undefined 或 null 都當成「沒有訊號」。

export function hasSignals(entry) {
  return entry?.signals != null && typeof entry.signals === 'object';
}

/** 這天的隔天結果已經算好（索引的 outcomes 有值）。 */
export function hasOutcomes(entry) {
  return entry?.outcomes != null && typeof entry.outcomes === 'object';
}

/** 有效交易日，新到舊。 */
export function availableDates(index) {
  const dates = index?.dates ?? {};
  return Object.keys(dates)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && dates[d]?.tradingDay !== false)
    .sort()
    .reverse();
}

/** 預設選最新一個有訊號的日期；都沒有就選最新日期；索引空的回 null。 */
export function defaultDate(index) {
  const list = availableDates(index);
  return list.find((d) => hasSignals(index.dates[d])) ?? list[0] ?? null;
}

/** 選定日期之前（不含當天）最新一個已有隔天結果的訊號日；沒有回 null。 */
export function prevOutcomeDate(index, date) {
  if (!date) return null;
  return availableDates(index).find((d) => d < date && hasOutcomes(index.dates[d])) ?? null;
}

/**
 * 下拉選單文字，例如 "2026-12-10 · S1 3／S2 1 · 已有結果（進場 2）"、
 * "2026-12-11 · S1 1／S2 0 · 等待結果" 或 "2026-12-09 · 尚無訊號"。
 */
export function dateOptionLabel(date, entry) {
  if (!hasSignals(entry)) return `${date} · 尚無訊號`;
  const s = entry.signals;
  const parts = [`S1 ${s.s1 ?? 0}`, `S2 ${s.s2 ?? 0}`];
  const result = hasOutcomes(entry) ? ` · 已有結果（進場 ${entry.outcomes.entered ?? 0}）` : ' · 等待結果';
  return `${date} · ${parts.join('／')}${s.backfilled ? ' · 補算' : ''}${result}`;
}
