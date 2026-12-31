// 飆股頁日期挑選用的純函式（日曆格子、鍵盤移動、前後一天）。日期一律 'YYYY-MM-DD' 字串。

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n) => String(n).padStart(2, '0');

export const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** 'YYYY-MM-DD' → { y, m(0 起算), d }；格式錯回 null。 */
export function parseIso(iso) {
  const m = ISO.exec(iso ?? '');
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
}

export function toIso(y, m, d) {
  const dt = new Date(Date.UTC(y, m, d));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 日期加減天數（用 UTC 算，不受夏令時間影響）。 */
export function addDays(iso, n) {
  const p = parseIso(iso);
  return p ? toIso(p.y, p.m, p.d + n) : null;
}

/** 日期加減月數；那個月沒有同一天時取月底（1/31 +1 月 → 2/28）。 */
export function addMonths(iso, n) {
  const p = parseIso(iso);
  if (!p) return null;
  const first = new Date(Date.UTC(p.y, p.m + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return toIso(first.getUTCFullYear(), first.getUTCMonth(), Math.min(p.d, last));
}

/** 'YYYY-MM' */
export function monthKey(iso) {
  return iso ? iso.slice(0, 7) : null;
}

/**
 * 某個月的日曆格子：固定 6 週 × 7 天（週日開頭），含前後月份補位的格子。
 * @returns {Array<Array<{ iso: string, day: number, inMonth: boolean }>>}
 */
export function monthGrid(y, m) {
  const startOffset = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const weeks = [];
  for (let w = 0; w < 6; w += 1) {
    const row = [];
    for (let i = 0; i < 7; i += 1) {
      const iso = toIso(y, m, 1 - startOffset + w * 7 + i);
      row.push({ iso, day: Number(iso.slice(8)), inMonth: Number(iso.slice(5, 7)) === m + 1 });
    }
    weeks.push(row);
  }
  return weeks;
}

/** 鍵盤移動：方向鍵 ±1 天／±7 天，PageUp／PageDown ±1 月，Home／End 到當週週日／週六。其他鍵回 null。 */
export function moveFocus(iso, key) {
  const p = parseIso(iso);
  if (!p) return null;
  const dow = new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay();
  switch (key) {
    case 'ArrowLeft': return addDays(iso, -1);
    case 'ArrowRight': return addDays(iso, 1);
    case 'ArrowUp': return addDays(iso, -7);
    case 'ArrowDown': return addDays(iso, 7);
    case 'PageUp': return addMonths(iso, -1);
    case 'PageDown': return addMonths(iso, 1);
    case 'Home': return addDays(iso, -dow);
    case 'End': return addDays(iso, 6 - dow);
    default: return null;
  }
}

/** 把日期夾在 [min, max] 之間（字串比較即可，格式固定）。 */
export function clampIso(iso, min, max) {
  if (!iso) return iso;
  if (min && iso < min) return min;
  if (max && iso > max) return max;
  return iso;
}

/** 在可選日期裡跳前／後一天。dir = -1 往舊、+1 往新；到頭回 null。 */
export function stepIn(dates, iso, dir) {
  if (!dates?.length || !iso) return null;
  const sorted = [...dates].sort();
  return dir < 0 ? ([...sorted].reverse().find((d) => d < iso) ?? null) : (sorted.find((d) => d > iso) ?? null);
}

/** 'YYYY-MM-DD' → '週四'。 */
export function weekdayOf(iso) {
  const p = parseIso(iso);
  return p ? `週${WEEKDAYS[new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay()]}` : '';
}
