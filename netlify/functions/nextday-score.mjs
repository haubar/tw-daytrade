// netlify/functions/nextday-score.mjs
//
// 隔日沖模組計分（排程函式，上限 30 秒）。
// 台灣 18:45：產生當日訊號（已存在就不重寫）。
// 台灣 22:45：補算 18:45 因缺資料沒算到的候選股，標示「補算」；已寫入的訊號不改。
// 歷史日期請用本機腳本 `npm run nextday:score`。

import { scoreDay } from './lib/nextday/score.mjs';
import { nextdayStore } from './lib/nextday/store.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// UTC 10:45 與 14:45 = 台灣 18:45 與 22:45，週一到週五。
export const config = { schedule: '45 10,14 * * 1-5' };

export default async () => {
  const now = new Date();
  const date = formatTaiwanIsoDate(now);
  const mode = now.getUTCHours() >= 14 ? 'fill' : 'initial';
  const r = await scoreDay(date, { store: nextdayStore(), config: nextdayConfig, mode, now });
  console.log(`[nextday-score] ${date} mode=${mode} ${JSON.stringify(r)}`);
  return new Response(null, { status: 204 });
};
