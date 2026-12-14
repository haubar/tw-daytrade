// netlify/functions/lib/nextday/collect-run.mjs
//
// 收集排程的共用處理（nextday-collect 與 nextday-collect-retry 共用）。

import { collectDay } from './collect.mjs';
import { nextdayStore } from './store.mjs';
import { formatTaiwanIsoDate } from '../trading-day.mjs';
import branchesConfig from '../../../../config/branches.json' with { type: 'json' };
import nextdayConfig from '../../../../config/nextday.json' with { type: 'json' };

export async function runCollect(tag = 'nextday-collect') {
  const date = formatTaiwanIsoDate(new Date());
  const status = await collectDay(date, {
    store: nextdayStore(),
    branches: branchesConfig.branches,
    config: { ...nextdayConfig.collect, version: nextdayConfig.version },
    live: true,
  });
  console.log(`[${tag}] ${date} tradingDay=${status.tradingDay} complete=${status.complete} missing=${status.missing.join(',') || '-'}`);
  return new Response(null, { status: 204 });
}
