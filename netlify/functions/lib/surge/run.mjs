// netlify/functions/lib/surge/run.mjs
//
// 飆股頁的讀寫：從 nextday store 讀精簡行情（day/{date}/lite.json），算出當天清單與最近 30 天的追蹤，
// 寫在同一個 store 的 surge/ 底下（不動 nextday 的任何資料）。

import { keys } from '../nextday/store.mjs';
import { tradingDatesUpTo } from '../nextday/score.mjs';
import { buildSeries, buildTrack, flagsFromStocks, scanDay } from './scan.mjs';

export const surgeKeys = {
  index: 'surge/index.json',
  day: (date) => `surge/day/${date}.json`,
  track: 'surge/track.json',
};

/** 算當天清單需要往前的交易日數：60 日線 + 前 9 天判斷「新出現」+ 緩衝。 */
export const HISTORY_DAYS = 75;

async function inBatches(items, size, fn) {
  const out = [];
  for (let k = 0; k < items.length; k += size) out.push(...(await Promise.all(items.slice(k, k + size).map(fn))));
  return out;
}

export async function loadNames(store) {
  const c = await store.get(keys.companies, { type: 'json' });
  return new Map((c?.list || []).map((x) => [x.code, { name: x.name, market: x.market }]));
}

export async function nextdayCodes(store, date) {
  const day = await store.get(keys.signals(date), { type: 'json' });
  return new Set((day?.signals || []).map((s) => s.code));
}

/** 當天的注意股／處置股標記；當天個股資料不在就回 null（畫面就不標）。 */
export async function loadFlags(store, date) {
  const stocks = await store.get(keys.stocks(date), { type: 'json' });
  return stocks ? flagsFromStocks(stocks, date) : null;
}

/** 把隔日沖清單上的股票標記出來（畫面上才給「看隔日沖卡片」連結）。 */
export function markNextday(doc, codes) {
  for (const p of doc.picks) p.onNextday = codes.has(p.code);
  return doc;
}

/** 依日期排序合併、去重、寫回索引。 */
export async function addToIndex(store, dates, now) {
  const idx = (await store.get(surgeKeys.index, { type: 'json' })) || { dates: [] };
  const all = [...new Set([...idx.dates, ...dates])].sort();
  const value = { dates: all, latest: all.at(-1) ?? null, updatedAt: now.toISOString() };
  await store.setJSON(surgeKeys.index, value);
  return value;
}

/**
 * 算某一天（通常是今天）的清單並更新追蹤。當天還沒有行情就不動作。
 * @returns {{ date, skipped?: string, count?, counts?, trackRows?, ms }}
 */
export async function runSurge(date, { store, config, now = new Date() }) {
  const t0 = Date.now();
  const index = await store.get(keys.index, { type: 'json' });
  const tradeDates = tradingDatesUpTo(index, date);
  if (tradeDates.at(-1) !== date) return { date, skipped: '不是交易日或還沒有收集紀錄', ms: Date.now() - t0 };

  // 當天清單要往前 HISTORY_DAYS 天；追蹤只用到最近 trackDays 天（加 10 日線所需的前幾天），已含在內
  const trackDates = tradeDates.slice(-config.trackDays);
  const need = tradeDates.slice(-Math.max(HISTORY_DAYS, config.trackDays + config.exit.maDays + 2));
  const [liteDays, names, codes, prevDocs, flags] = await Promise.all([
    inBatches(need, 25, async (d) => ({ date: d, lite: await store.get(keys.lite(d), { type: 'json' }) })),
    loadNames(store),
    nextdayCodes(store, date),
    inBatches(trackDates.slice(0, -1), 25, (d) => store.get(surgeKeys.day(d), { type: 'json' })),
    loadFlags(store, date),
  ]);
  if (!liteDays.at(-1)?.lite) return { date, skipped: '當天行情還沒收好', ms: Date.now() - t0 };

  const seriesMap = buildSeries(liteDays);
  const doc = markNextday(scanDay(seriesMap, date, names, config, flags), codes);
  doc.computedAt = now.toISOString();
  await store.setJSON(surgeKeys.day(date), doc);
  await addToIndex(store, [date], now);

  const docs = [...prevDocs.filter(Boolean), doc];
  const track = { ...buildTrack(docs, seriesMap, config), updatedAt: now.toISOString() };
  await store.setJSON(surgeKeys.track, track);
  return { date, count: doc.count, counts: doc.counts, trackRows: track.rows.length, ms: Date.now() - t0 };
}
