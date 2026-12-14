// scripts/nextday-cli.mjs — 本機腳本共用：日期參數與 Netlify 認證。

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const DEFAULT_SITE_ID = '811b0851-7146-41a9-a660-d9248e327b5c'; // tw-daytrade

export function weekdaysBetween(from, to) {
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

export function parseDateArgs(argv) {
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
  args.dates = args.dates ?? (args.from && args.to ? weekdaysBetween(args.from, args.to) : null);
  if (!args.dates?.length || args.dates.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) {
    console.error('請指定 --from YYYY-MM-DD --to YYYY-MM-DD，或 --dates YYYY-MM-DD,...');
    process.exit(1);
  }
  return args;
}

function readCliToken() {
  for (const p of [join(homedir(), 'Library/Preferences/netlify/config.json'), join(homedir(), '.config/netlify/config.json')]) {
    try {
      const cfg = JSON.parse(readFileSync(p, 'utf8'));
      const token = cfg.users?.[cfg.userId]?.auth?.token;
      if (token) return token;
    } catch {
      // 試下一個路徑
    }
  }
  return null;
}

/** 認證：NETLIFY_AUTH_TOKEN，沒有就讀 netlify CLI 登入設定。 */
export function netlifyAuth() {
  const token = process.env.NETLIFY_AUTH_TOKEN || readCliToken();
  if (!token) {
    console.error('找不到 Netlify token：請設定 NETLIFY_AUTH_TOKEN，或先執行 netlify login');
    process.exit(1);
  }
  return { siteID: process.env.NETLIFY_SITE_ID || DEFAULT_SITE_ID, token };
}
