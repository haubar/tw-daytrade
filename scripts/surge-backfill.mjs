#!/usr/bin/env node
// scripts/surge-backfill.mjs
//
// 飆股頁歷史回補：把 --from（預設 2025-01-02）到最新交易日的每天清單算出來，寫進 nextday store 的 surge/。
// 用法：
//   node scripts/surge-backfill.mjs --dry-run                 只算、不寫，印出每天筆數與追蹤摘要
//   node scripts/surge-backfill.mjs                           寫入正式站
//   --from 2025-01-02  --cache <資料夾>（已下載的 {date}.json 精簡行情，有就不重抓）
//   --flags-days 60   最近幾個交易日要標注意股／處置股（要讀當天完整個股資料，較慢；更早的不標）
// 只寫 surge/day/*、surge/index.json、surge/track.json，不動 nextday 其他資料。

import fs from 'node:fs';
import { netlifyAuth } from './nextday-cli.mjs';
import { keys, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { tradingDatesUpTo } from '../netlify/functions/lib/nextday/score.mjs';
import { buildSeries, buildTrack, scanDay } from '../netlify/functions/lib/surge/scan.mjs';
import { addToIndex, loadFlags, loadNames, markNextday, nextdayCodes, surgeKeys } from '../netlify/functions/lib/surge/run.mjs';
import config from '../config/surge.json' with { type: 'json' };

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : null;
};
const dryRun = process.argv.includes('--dry-run');
const from = arg('--from') || '2025-01-02';
const cache = arg('--cache');
const flagsDays = Number(arg('--flags-days') ?? 60);

const store = nextdayStore(netlifyAuth());
const index = await store.get(keys.index, { type: 'json' });
const all = tradingDatesUpTo(index, '9999-12-31');
const targets = all.filter((d) => d >= from);
console.log(`交易日 ${all.length} 天，要算 ${targets.length} 天（${targets[0]}～${targets.at(-1)}）${dryRun ? '［試算，不寫入］' : ''}`);

const liteDays = [];
for (let k = 0; k < all.length; k += 20) {
  liteDays.push(
    ...(await Promise.all(
      all.slice(k, k + 20).map(async (d) => {
        const f = cache && `${cache}/${d}.json`;
        if (f && fs.existsSync(f)) return { date: d, lite: JSON.parse(fs.readFileSync(f, 'utf8')) };
        return { date: d, lite: await store.get(keys.lite(d), { type: 'json' }) };
      }),
    )),
  );
}
console.log(`精簡行情讀到 ${liteDays.filter((x) => x.lite).length} 天`);

const seriesMap = buildSeries(liteDays);
const names = await loadNames(store);
const docs = [];
const now = new Date();
for (let k = 0; k < targets.length; k += 20) {
  const batch = targets.slice(k, k + 20);
  const flagFrom = targets[Math.max(0, targets.length - flagsDays)];
  const [codes, flags] = await Promise.all([
    Promise.all(batch.map((d) => nextdayCodes(store, d))),
    Promise.all(batch.map((d) => (d >= flagFrom ? loadFlags(store, d) : null))),
  ]);
  batch.forEach((d, j) => {
    const doc = markNextday(scanDay(seriesMap, d, names, config, flags[j]), codes[j]);
    doc.computedAt = now.toISOString();
    docs.push(doc);
  });
}
const track = { ...buildTrack(docs.slice(-config.trackDays), seriesMap, config), updatedAt: now.toISOString() };
const avg = docs.reduce((t, d) => t + d.count, 0) / docs.length;
console.log(`平均每天 ${avg.toFixed(1)} 檔；最後一天 ${docs.at(-1).date}：${JSON.stringify(docs.at(-1).counts)}`);
console.log(`追蹤 ${track.from}～${track.to}：${track.rows.length} 筆，${JSON.stringify(track.summary)}`);

if (!dryRun) {
  for (let k = 0; k < docs.length; k += 20) await Promise.all(docs.slice(k, k + 20).map((doc) => store.setJSON(surgeKeys.day(doc.date), doc)));
  await addToIndex(store, docs.map((d) => d.date), now);
  await store.setJSON(surgeKeys.track, track);
  console.log(`已寫入 ${docs.length} 天、索引與追蹤`);
}
