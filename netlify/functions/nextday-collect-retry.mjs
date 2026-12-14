// netlify/functions/nextday-collect-retry.mjs
//
// 18:38 補抓：18:30 收集若因 30 秒時限跳過部分來源，這次只抓沒成功的，讓 18:45 計分時資料較齊。
// 邏輯與 nextday-collect 相同（Netlify 每個函式只能有一個排程，所以另開一個檔案）。

import { runCollect } from './lib/nextday/collect-run.mjs';

// UTC 10:38 = 台灣 18:38，週一到週五。
export const config = { schedule: '38 10 * * 1-5' };

export default () => runCollect('nextday-collect-retry');
