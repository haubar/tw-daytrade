#!/usr/bin/env node
// scripts/nextday-outcome.mjs
//
// 本機計算歷史訊號的 T+1 結果並重算報表。
//   npm run nextday:outcome -- --from 2026-11-03 --to 2026-12-10

import { outcomeDay, refreshReport, updateTrendReturns } from '../netlify/functions/lib/nextday/outcome.mjs';
import { nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { netlifyAuth, parseDateArgs } from './nextday-cli.mjs';
import nextdayConfig from '../config/nextday.json' with { type: 'json' };

const args = parseDateArgs(process.argv.slice(2));
const store = nextdayStore(netlifyAuth());
for (const date of args.dates) {
  const r = await outcomeDay(date, { store, config: nextdayConfig });
  console.log(`${date}  ${r.skipped ?? `T+1 ${r.tradeDate}：訊號 ${r.count}、進場 ${r.entered}、對照組 ${r.control}`}`);
}
const trend = await updateTrendReturns({ store, config: nextdayConfig, upTo: '9999-12-31', dates: args.dates });
console.log(`趨勢標籤報酬：${trend.updated} 筆`);
const report = await refreshReport({ store, config: nextdayConfig });
console.log(`報表：${report.days} 天（${report.from} ~ ${report.to}）`);
for (const row of report.groups.strategy.filter((x) => x.segment === 'all')) {
  console.log(`  ${row.key.padEnd(8)} 筆數 ${row.count}  進場 ${row.entered}  勝率 ${row.winRate ?? '—'}%  期望值 ${row.avgNetPct ?? '—'}%  最大虧損 ${row.maxLossPct ?? '—'}%  停損 ${row.stopped}`);
}
for (const row of report.groups.control.filter((x) => x.segment === 'all')) {
  console.log(`  對照 ${row.key.padEnd(8)} 筆數 ${row.count}  進場 ${row.entered}  勝率 ${row.winRate ?? '—'}%  期望值 ${row.avgNetPct ?? '—'}%  最大虧損 ${row.maxLossPct ?? '—'}%`);
}
for (const row of report.trend) {
  console.log(`  趨勢 ${row.name}${row.direction === 'bullish' ? '' : '（轉弱）'} ${row.count} 筆  ` + nextdayConfig.trend.horizons.map((h) => `${h}日 ${row[`r${h}`].avg ?? '—'}%（${row[`r${h}`].n}）`).join('  '));
}
for (const row of report.groups.riskLevel.filter((x) => x.segment === 'all')) {
  console.log(`  風險 ${String(row.key).padEnd(8)} 進場 ${row.entered}  勝率 ${row.winRate ?? '—'}%  期望值 ${row.avgNetPct ?? '—'}%  最大虧損 ${row.maxLossPct ?? '—'}%`);
}
