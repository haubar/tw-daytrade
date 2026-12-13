#!/usr/bin/env node
// scripts/nextday-backfill.mjs
//
// 隔日沖模組歷史回補（本機執行；Netlify 免費方案沒有背景函式，PLAN §6）。
// 逐日呼叫與排程相同的 collectDay，寫進 Netlify Blobs 的 `nextday` store。
//
// 用法：
//   npm run nextday:backfill -- --from 2026-11-01 --to 2026-12-11
//   npm run nextday:backfill -- --dates 2026-12-10,2026-12-11 --force
//   npm run nextday:backfill -- --from 2026-12-08 --to 2026-12-11 --dry-run   # 不寫 Blobs，只印結果
//
// 認證：環境變數 NETLIFY_AUTH_TOKEN；沒有設定時讀 netlify CLI 的登入設定。
// 站台：環境變數 NETLIFY_SITE_ID，預設 tw-daytrade。

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { formatTaiwanIsoDate } from '../netlify/functions/lib/trading-day.mjs';
import { collectDay } from '../netlify/functions/lib/nextday/collect.mjs';
import { memoryStore, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import branchesConfig from '../config/branches.json' with { type: 'json' };
import nextdayConfig from '../config/nextday.json' with { type: 'json' };

const DEFAULT_SITE_ID = '811b0851-7146-41a9-a660-d9248e327b5c'; // tw-daytrade

function parseArgs(argv) {
  const args = { force: false, dryRun: false, pauseDayMs: 3000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--from') args.from = argv[++i];
    else if (a === '--to') args.to = argv[++i];
    else if (a === '--dates') args.dates = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--force') args.force = true;
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--pause-day-ms') args.pauseDayMs = Number(argv[++i]);
    else throw new Error(`未知參數 ${a}`);
  }
  return args;
}

function weekdaysBetween(from, to) {
  const out = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

function readCliToken() {
  const candidates = [
    join(homedir(), 'Library/Preferences/netlify/config.json'),
    join(homedir(), '.config/netlify/config.json'),
  ];
  for (const p of candidates) {
    try {
      const cfg = JSON.parse(readFileSync(p, 'utf8'));
      const user = cfg.users?.[cfg.userId];
      if (user?.auth?.token) return user.auth.token;
    } catch {
      // 試下一個路徑
    }
  }
  return null;
}

const args = parseArgs(process.argv.slice(2));
const dates = args.dates ?? (args.from && args.to ? weekdaysBetween(args.from, args.to) : null);
if (!dates?.length || dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
  console.error('請指定 --from YYYY-MM-DD --to YYYY-MM-DD，或 --dates YYYY-MM-DD,...');
  process.exit(1);
}

let store;
if (args.dryRun) {
  store = memoryStore();
} else {
  const token = process.env.NETLIFY_AUTH_TOKEN || readCliToken();
  if (!token) {
    console.error('找不到 Netlify token：請設定 NETLIFY_AUTH_TOKEN，或先執行 netlify login');
    process.exit(1);
  }
  store = nextdayStore({ siteID: process.env.NETLIFY_SITE_ID || DEFAULT_SITE_ID, token });
}

console.log(`回補 ${dates.length} 天（${dates[0]} ~ ${dates.at(-1)}）${args.dryRun ? '［dry-run，不寫 Blobs］' : ''}`);
let incomplete = 0;
for (const [i, date] of dates.entries()) {
  if (i > 0) await new Promise((r) => setTimeout(r, args.pauseDayMs));
  const started = Date.now();
  try {
    const s = await collectDay(date, {
      store,
      branches: branchesConfig.branches,
      config: { ...nextdayConfig.collect, version: nextdayConfig.version },
      force: args.force,
      live: date === formatTaiwanIsoDate(new Date()),
    });
    const tag = s.tradingDay === false ? '休市' : s.complete ? '完整' : `缺 ${s.missing.join(',')}`;
    if (s.tradingDay !== false && !s.complete) incomplete++;
    console.log(`${date}  ${tag}  股票 ${s.counts.stocks}  分點列 ${s.counts.branchRows}  ${((Date.now() - started) / 1000).toFixed(1)}s`);
    for (const [id, src] of Object.entries(s.sources)) {
      if (!['ok', 'unavailable'].includes(src.status) && s.tradingDay !== false) console.log(`    ${id}: ${src.status} ${src.error ?? ''}`);
    }
  } catch (err) {
    incomplete++;
    console.log(`${date}  失敗：${err?.message || err}`);
  }
}
process.exit(incomplete ? 2 : 0);
