// netlify/functions/nextday-surge.mjs
//
// 飆股頁每日計算：隔日沖計分之後跑，當天行情（lite）收好了就算清單並更新最近 30 天的追蹤。
// 每次都整天重算覆蓋，所以晚一點的輪次會用到較完整的資料（例如法人買賣超）。

import { runSurge } from './lib/surge/run.mjs';
import { nextdayStore } from './lib/nextday/store.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import surgeConfig from '../../config/surge.json' with { type: 'json' };

// UTC 10:55／12:55／14:55／15:55 = 台灣 18:55／20:55／22:55／23:55，週一到週五（各在隔日沖計分後 10 分鐘）。
export const config = { schedule: '55 10,12,14,15 * * 1-5' };

export default async () => {
  const now = new Date();
  const date = formatTaiwanIsoDate(now);
  const r = await runSurge(date, { store: nextdayStore(), config: surgeConfig, now });
  console.log(`[nextday-surge] ${JSON.stringify(r)}`);
  return new Response(null, { status: 204 });
};
