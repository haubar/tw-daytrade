// netlify/functions/nextday-collect.mjs
//
// 隔日沖模組每日資料收集（排程函式，上限 30 秒）。
// 台灣時間 18:30 收集當日資料；19:30、20:30、22:30 再跑，只補抓尚未成功的來源（例如融資融券較晚公布）。
// 18:38 另由 nextday-collect-retry 補抓 18:30 因時限跳過的來源，讓 18:45 計分時資料較齊。
// 休市日：上市與上櫃行情都回「無資料」，只記狀態，不寫資料。
// 指定日期重抓與歷史回補請用本機腳本 `npm run nextday:backfill`。

import { runCollect } from './lib/nextday/collect-run.mjs';

// UTC 10:30、11:30、12:30、14:30 = 台灣 18:30、19:30、20:30、22:30，週一到週五。
export const config = { schedule: '30 10,11,12,14 * * 1-5' };

export default () => runCollect('nextday-collect');
