#!/usr/bin/env node
// scripts/nextday-score.mjs
//
// 本機重建歷史訊號（mode=historical，覆寫並標示 historical）。需要先用 nextday:backfill 收集資料。
//   npm run nextday:score -- --from 2026-12-07 --to 2026-12-11
//   npm run nextday:score -- --dates 2026-12-10 --dry-run   # 不寫 Blobs，印出訊號摘要（仍會讀正式 store）

import { scoreDay } from '../netlify/functions/lib/nextday/score.mjs';
import { keys, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { netlifyAuth, parseDateArgs } from './nextday-cli.mjs';
import nextdayConfig from '../config/nextday.json' with { type: 'json' };

const args = parseDateArgs(process.argv.slice(2));
const real = nextdayStore(netlifyAuth());
// dry-run：讀正式 store，寫入只留在記憶體
const store = args.dryRun
  ? (() => {
      const mem = new Map();
      return {
        get: async (k, o) => (mem.has(k) ? (o?.type === 'json' ? JSON.parse(mem.get(k)) : mem.get(k)) : real.get(k, o)),
        set: async (k, v) => mem.set(k, String(v)),
        setJSON: async (k, v) => mem.set(k, JSON.stringify(v)),
      };
    })()
  : real;

for (const date of args.dates) {
  // 網路偶發逾時：每天最多重試 3 次
  let r;
  for (let attempt = 1; ; attempt++) {
    try {
      r = await scoreDay(date, { store, config: nextdayConfig, mode: 'historical' });
      break;
    } catch (err) {
      if (attempt >= 3) {
        console.log(`${date}  失敗：${err?.message || err}`);
        r = { skipped: `失敗：${err?.message || err}` };
        break;
      }
      console.log(`${date}  第 ${attempt} 次失敗（${err?.cause?.code || err?.message}），5 秒後重試`);
      await new Promise((res) => setTimeout(res, 5000));
    }
  }
  console.log(`${date}  ${r.skipped ?? `訊號 ${r.count}（S1 ${r.s1}、S2 ${r.s2}） ${(r.ms / 1000).toFixed(1)}s`}`);
  if (args.dryRun && !r.skipped) {
    const day = await store.get(keys.signals(date), { type: 'json' });
    console.log(`    大盤 ${day.market.state} ${day.market.reasons.join('；')}`);
    for (const s of day.signals) {
      console.log(`    ${s.strategy.padEnd(4)} ${s.code} ${s.name.padEnd(6)} ${s.label} 壓力 ${s.pressure} 承接 ${s.support} 風險 ${s.risk}(${s.riskLevel}) 部位 ${s.position} ${s.flags.join(',')}`);
    }
    for (const e of day.excluded) console.log(`    排除 ${e.code} ${e.name}：${e.reason}`);
  }
}
