// netlify/functions/nextday-collect.mjs
//
// 隔日沖模組每日資料收集（排程函式，上限 30 秒）。
// 台灣時間 18:30 收集當日資料；22:30 再跑一次，只補抓尚未成功的來源（例如融資融券較晚公布）。
// 休市日：上市與上櫃行情都回「無資料」，只記狀態，不寫資料。
// 指定日期重抓與歷史回補請用本機腳本 `npm run nextday:backfill`。

import { collectDay } from './lib/nextday/collect.mjs';
import { nextdayStore } from './lib/nextday/store.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import branchesConfig from '../../config/branches.json' with { type: 'json' };
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// UTC 10:30 與 14:30 = 台灣 18:30 與 22:30，週一到週五。
export const config = { schedule: '30 10,14 * * 1-5' };

export default async () => {
  const date = formatTaiwanIsoDate(new Date());
  const status = await collectDay(date, {
    store: nextdayStore(),
    branches: branchesConfig.branches,
    config: { ...nextdayConfig.collect, version: nextdayConfig.version },
    live: true,
  });
  console.log(`[nextday-collect] ${date} tradingDay=${status.tradingDay} complete=${status.complete} missing=${status.missing.join(',') || '-'}`);
  return new Response(null, { status: 204 });
};
