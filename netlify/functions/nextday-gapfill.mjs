// netlify/functions/nextday-gapfill.mjs
//
// 回吐率缺值補值（排程函式，上限 30 秒）。台灣 22:15，新的缺值先補，每次上限 maxPagesPerRun 頁，補不完留到隔天。
// 歷史缺值請用本機 `npm run nextday:gapfill`。

import { fillGaps } from './lib/nextday/gapfill.mjs';
import { keys, nextdayStore } from './lib/nextday/store.mjs';
import { tradingDatesUpTo } from './lib/nextday/score.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// UTC 14:15 = 台灣 22:15，週一到週五。
export const config = { schedule: '15 14 * * 1-5' };

export default async () => {
  const store = nextdayStore();
  const today = formatTaiwanIsoDate(new Date());
  const index = await store.get(keys.index, { type: 'json' });
  const dates = tradingDatesUpTo(index, today).slice(-(nextdayConfig.pressure.replay.windowDays + 1));
  const days = await Promise.all(dates.map(async (d) => ({ date: d, rows: (await store.get(keys.branches(d), { type: 'json' })) || [] })));
  const r = await fillGaps({
    store,
    days,
    tradingDates: dates,
    cfg: { ...nextdayConfig.pressure.replay, gapfillPauseMs: nextdayConfig.gapfill.pauseMs },
    maxPages: nextdayConfig.gapfill.maxPagesPerRun,
    budgetMs: nextdayConfig.gapfill.budgetMs,
  });
  console.log(`[nextday-gapfill] ${today} pages=${r.pages} filled=${r.filled} remaining=${r.remaining} errors=${r.errors.length}`);
  return new Response(null, { status: 204 });
};
