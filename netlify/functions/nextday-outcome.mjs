// netlify/functions/nextday-outcome.mjs
//
// M3 結果回填（排程函式）。台灣 18:50：今天是 T+1，計算「前一個訊號日 T」的結果，並重算報表。
// 歷史日期請用本機腳本 `npm run nextday:outcome`。

import { outcomeDay, refreshReport, updateTrendReturns } from './lib/nextday/outcome.mjs';
import { keys, nextdayStore } from './lib/nextday/store.mjs';
import { tradingDatesUpTo } from './lib/nextday/score.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// UTC 10:50 = 台灣 18:50，週一到週五。
export const config = { schedule: '50 10 * * 1-5' };

export default async () => {
  const store = nextdayStore();
  const today = formatTaiwanIsoDate(new Date());
  const index = await store.get(keys.index, { type: 'json' });
  // 找 tradeDate = 今天的訊號日，以及還沒有結果、T+1 已收集的舊訊號日（補漏）
  const pending = tradingDatesUpTo(index, today)
    .filter((d) => d < today && index.dates[d].signals && !index.dates[d].outcomes)
    .slice(-5);
  const results = [];
  for (const d of pending) results.push(await outcomeDay(d, { store, config: nextdayConfig }));
  const trend = await updateTrendReturns({ store, config: nextdayConfig, upTo: today });
  const report = await refreshReport({ store, config: nextdayConfig });
  console.log(`[nextday-outcome] ${today} ${JSON.stringify(results)} trend=${JSON.stringify(trend)} reportDays=${report.days}`);
  return new Response(null, { status: 204 });
};
