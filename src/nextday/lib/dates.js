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
 * 某個訊號日的摘要，例如 "做多 3／放空 1 · 已對答案：進場 2 檔"、"做多 1／放空 0 · 補算 · 還沒對答案" 或 "尚無訊號"。
 * 2026-12-17 克拉克：原本「等待結果」像清單還沒好、「已有結果（進場 N）」像賺了 N 檔，改成白話。
 */
export function dateSummary(entry) {
  if (!hasSignals(entry)) return '尚無訊號';
  const s = entry.signals;
  const parts = [`做多 ${s.s1 ?? 0}`, `放空 ${s.s2 ?? 0}`];
  const entered = entry.outcomes?.entered ?? 0;
  const result = hasOutcomes(entry)
    ? ` · 已對答案：${entered ? `進場 ${entered} 檔` : '沒有進場'}`
    : ' · 還沒對答案';
  return `${parts.join('／')}${s.backfilled ? ' · 補算' : ''}${result}`;
}

/** 日期加摘要，例如 "2026-12-10 · 做多 3／放空 1 · 還沒對答案"。 */
export function dateOptionLabel(date, entry) {
  return `${date} · ${dateSummary(entry)}`;
}

/**
 * 日曆可以點的訊號日（新到舊）：只留有訊號的交易日；一天都沒有時退回全部交易日，
 * 讓畫面至少能顯示「尚無訊號」。2026-12-27 下拉改日曆。
 */
export function pickableDates(index) {
  const list = availableDates(index);
  const withSignals = list.filter((d) => hasSignals(index.dates[d]));
  return withSignals.length ? withSignals : list;
}

/** 日曆格子上的小點：'done' 已對答案、'pending' 還沒對答案、null 不標。 */
export function dateMark(entry) {
  if (!hasSignals(entry)) return null;
  return hasOutcomes(entry) ? 'done' : 'pending';
}

/**
 * 在可選日期（新到舊）裡往前／往後跳一天。dir = -1 往舊（前一天）、+1 往新（後一天）。
 * 目前日期不在清單裡時，跳到該方向最近的一天；到頭了回 null。
 */
export function stepDate(list, date, dir) {
  if (!list?.length || !date) return null;
  if (dir < 0) return list.find((d) => d < date) ?? null;
  for (let i = list.length - 1; i >= 0; i -= 1) if (list[i] > date) return list[i];
  return null;
}

/** 'YYYY-MM-DD' → 當地時間 Date（日曆元件用）；格式錯回 null。 */
export function isoToDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** 當地時間 Date 或 { year, month(0 起算), day } → 'YYYY-MM-DD'。 */
export function dateToIso(d) {
  if (!d) return null;
  const [y, m, day] = d instanceof Date ? [d.getFullYear(), d.getMonth(), d.getDate()] : [d.year, d.month, d.day];
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 最舊到最新之間、不在清單裡的日期（'YYYY-MM-DD'，舊到新），給日曆停用。 */
export function missingDates(list) {
  if (!list?.length) return [];
  const have = new Set(list);
  const sorted = [...list].sort();
  const end = isoToDate(sorted[sorted.length - 1]);
  const out = [];
  for (const d = isoToDate(sorted[0]); d <= end; d.setDate(d.getDate() + 1)) {
    const iso = dateToIso(d);
    if (!have.has(iso)) out.push(iso);
  }
  return out;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 'YYYY-MM-DD' → '週四'；格式錯回空字串。 */
export function weekdayLabel(iso) {
  const d = isoToDate(iso);
  return d ? `週${WEEKDAYS[d.getDay()]}` : '';
}
