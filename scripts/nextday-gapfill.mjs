#!/usr/bin/env node
// scripts/nextday-gapfill.mjs
//
// 本機補回吐率缺值（不限頁數）。補的是「截至 --to 的最近 windowDays 個交易日」範圍內的缺值。
//   npm run nextday:gapfill -- --to 2026-12-11
//   npm run nextday:gapfill -- --to 2026-12-11 --max-pages 50

import { fillGaps } from '../netlify/functions/lib/nextday/gapfill.mjs';
import { keys, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { tradingDatesUpTo } from '../netlify/functions/lib/nextday/score.mjs';
import { netlifyAuth } from './nextday-cli.mjs';
import nextdayConfig from '../config/nextday.json' with { type: 'json' };

const argv = process.argv.slice(2);
const to = argv[argv.indexOf('--to') + 1];
const maxPages = argv.includes('--max-pages') ? Number(argv[argv.indexOf('--max-pages') + 1]) : Infinity;
if (!argv.includes('--to') || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
  console.error('請指定 --to YYYY-MM-DD');
  process.exit(1);
}

const store = nextdayStore(netlifyAuth());
const index = await store.get(keys.index, { type: 'json' });
const dates = tradingDatesUpTo(index, to).slice(-(nextdayConfig.pressure.replay.windowDays + 1));
console.log(`讀取 ${dates.length} 天分點資料（${dates[0]} ~ ${dates.at(-1)}）`);
const days = await Promise.all(dates.map(async (d) => ({ date: d, rows: (await store.get(keys.branches(d), { type: 'json' })) || [] })));
const started = Date.now();
const r = await fillGaps({
  store,
  days,
  tradingDates: dates,
  cfg: { ...nextdayConfig.pressure.replay, gapfillPauseMs: nextdayConfig.gapfill.pauseMs },
  maxPages,
  log: (m) => console.log(`  ${m}`),
});
console.log(`抓 ${r.pages} 頁，補 ${r.filled} 筆，剩 ${r.remaining} 組，錯誤 ${r.errors.length}，${((Date.now() - started) / 1000).toFixed(0)}s`);
for (const e of r.errors) console.log(`  錯誤 ${e}`);
