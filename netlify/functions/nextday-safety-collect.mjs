// netlify/functions/nextday-safety-collect.mjs
//
// 23:30 保險收集：當天資料已完整（或非交易日）就直接結束，不抓也不寫；
// 有來源失敗才補抓（collectDay 只抓沒成功的來源）。之後 23:45 的保險計分會重算資料不足的訊號。

import { runCollect } from './lib/nextday/collect-run.mjs';
import { checkCollect } from './lib/nextday/safety.mjs';
import { nextdayStore } from './lib/nextday/store.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';

// UTC 15:30 = 台灣 23:30，週一到週五。
export const config = { schedule: '30 15 * * 1-5' };

export default async () => {
  const date = formatTaiwanIsoDate(new Date());
  const gap = await checkCollect(nextdayStore(), date);
  if (!gap) {
    console.log(`[nextday-safety-collect] ${date} 資料已完整或非交易日，不動作`);
    return new Response(null, { status: 204 });
  }
  console.log(`[nextday-safety-collect] ${date} ${gap}，補抓`);
  return runCollect('nextday-safety-collect');
};
