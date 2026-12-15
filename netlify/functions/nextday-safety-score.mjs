// netlify/functions/nextday-safety-score.mjs
//
// 23:45 保險計分：當天訊號都完整（或非交易日）就直接結束，不重算也不寫；
// 還有「資料不足」或沒有訊號時，用 fill 模式補（只重算不完整的、加入新候選，完整的不動）。

import { scoreDay } from './lib/nextday/score.mjs';
import { checkScore } from './lib/nextday/safety.mjs';
import { nextdayStore } from './lib/nextday/store.mjs';
import { formatTaiwanIsoDate } from './lib/trading-day.mjs';
import nextdayConfig from '../../config/nextday.json' with { type: 'json' };

// UTC 15:45 = 台灣 23:45，週一到週五。
export const config = { schedule: '45 15 * * 1-5' };

export default async () => {
  const now = new Date();
  const date = formatTaiwanIsoDate(now);
  const store = nextdayStore();
  const gap = await checkScore(store, date);
  if (!gap) {
    console.log(`[nextday-safety-score] ${date} 訊號已完整或非交易日，不動作`);
    return new Response(null, { status: 204 });
  }
  const r = await scoreDay(date, { store, config: nextdayConfig, mode: 'fill', now });
  console.log(`[nextday-safety-score] ${date} ${gap} → ${JSON.stringify(r)}`);
  return new Response(null, { status: 204 });
};
