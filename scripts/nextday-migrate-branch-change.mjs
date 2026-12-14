#!/usr/bin/env node
// scripts/nextday-migrate-branch-change.mjs
//
// 一次性：替 2026-12-14 以前收集的 branches.json 補上 changePct（個股當天漲跌幅）。
// 新收集的資料由 collect.mjs 直接寫入，不需要再跑。可重複執行（已有欄位的列會覆寫成同樣的值）。
//   node scripts/nextday-migrate-branch-change.mjs --from 2026-10-30 --to 2026-12-11

import { keys, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { netlifyAuth, parseDateArgs } from './nextday-cli.mjs';

const args = parseDateArgs(process.argv.slice(2));
const store = nextdayStore(netlifyAuth());
for (const date of args.dates) {
  const [stocks, branches] = await Promise.all([store.get(keys.stocks(date), { type: 'json' }), store.get(keys.branches(date), { type: 'json' })]);
  if (!stocks || !branches) {
    console.log(`${date}  略過（沒有資料）`);
    continue;
  }
  // stocks 只有普通股；ETF 等不在其中，記 null（回吐率本來就只用普通股）
  const chg = new Map(stocks.map((s) => [s.code, s.changePct]));
  const rows = branches.map((r) => ({ ...r, changePct: chg.has(r.code) ? chg.get(r.code) : null }));
  await store.setJSON(keys.branches(date), rows);
  console.log(`${date}  ${rows.length} 列，有漲跌幅 ${rows.filter((r) => r.changePct !== null).length} 列`);
}
