#!/usr/bin/env node
// scripts/nextday-holdings-eval.mjs
//
// 回測「分點剩餘張數」值不值得做（2026-12-16）。只讀 Blobs，向富邦 zco0 抓逐日進出，快取在本機 JSON。
//   node scripts/nextday-holdings-eval.mjs --from 2026-11-17 --to 2026-12-11 --cache /path/cache.json
//
// 每個樣本＝（D 日、分點、個股），個股取自該分點 D 日大買／大賣各前 10 名普通股。
// 抓 zco0 區間 [D 前 4 個交易日, D+1]：
//   today = D 日淨買賣、rem5 = D 往回 5 日累計（剩餘張數）、prior = rem5 − today（D 以前留下的）、next = D+1 淨買賣。
// 股價用 stocks(D+1)：開盤→收盤（o2c）、前收→收盤（c2c）。

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { keys, nextdayStore } from '../netlify/functions/lib/nextday/store.mjs';
import { fetchZco0 } from '../netlify/functions/lib/nextday/sources/fubon.mjs';
import { holdingTargets } from '../netlify/functions/lib/nextday/holdings.mjs';
import { netlifyAuth } from './nextday-cli.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const from = arg('--from');
const to = arg('--to');
const cachePath = arg('--cache');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const store = nextdayStore(netlifyAuth());
const index = await store.get(keys.index, { type: 'json' });
const trading = Object.entries(index.dates).filter(([, v]) => v.tradingDay === true).map(([d]) => d).sort();
const cache = cachePath && existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const save = () => cachePath && writeFileSync(cachePath, JSON.stringify(cache));

const samples = [];
for (const D of trading.filter((d) => d >= from && d <= to)) {
  const i = trading.indexOf(D);
  const next = trading[i + 1];
  if (!next || i < 4) continue;
  const win = trading.slice(i - 4, i + 1);
  const [rows, stocksD, stocksN] = await Promise.all([
    store.get(keys.branches(D), { type: 'json' }),
    store.get(keys.stocks(D), { type: 'json' }),
    store.get(keys.stocks(next), { type: 'json' }),
  ]);
  const sD = new Map(stocksD.map((s) => [s.code, s]));
  const sN = new Map(stocksN.map((s) => [s.code, s]));
  const targets = holdingTargets(rows, 10);
  let fetched = 0;
  for (const t of targets) {
    const key = `${D}|${t.branchId}|${t.code}`;
    if (!cache[key]) {
      try {
        cache[key] = await fetchZco0({ code: t.code, a: t.brokerId, b: t.branchId, from: win[0], to: next });
      } catch (err) {
        cache[key] = { error: String(err?.message || err) };
      }
      fetched++;
      if (fetched % 20 === 0) save();
      await sleep(500);
    }
    const z = cache[key];
    if (!Array.isArray(z)) continue;
    const by = new Map(z.map((r) => [r.date, r.netLots]));
    const net = (d) => by.get(d) ?? 0;
    const today = net(D);
    const rem5 = win.reduce((s, d) => s + net(d), 0);
    const a = sD.get(t.code);
    const b = sN.get(t.code);
    if (!a?.volume || !b?.open || !b?.close || !b?.prevClose) continue;
    samples.push({
      D, branchId: t.branchId, code: t.code, side: t.side, today, rem5, prior: rem5 - today, next: net(next),
      volLots: a.volume / 1000, changePct: a.changePct,
      o2c: ((b.close - b.open) / b.open) * 100, c2c: ((b.close - b.prevClose) / b.prevClose) * 100,
    });
  }
  save();
  console.error(`${D}：目標 ${targets.length}、本次抓 ${fetched}、累計樣本 ${samples.length}`);
}

// ---------- 統計 ----------
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const f = (v, d = 2) => (v === null ? '—' : v.toFixed(d));
const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(1)}%` : '—');
const row = (label, list) => {
  const sold = list.filter((s) => s.next < 0).length;
  const bought = list.filter((s) => s.next > 0).length;
  const sellFrac = avg(list.filter((s) => s.rem5 > 0).map((s) => Math.max(0, -s.next) / s.rem5));
  console.log(`${label.padEnd(28)} n=${String(list.length).padStart(4)}  隔天淨賣 ${pct(sold, list.length).padStart(6)}  淨買 ${pct(bought, list.length).padStart(6)}  賣掉剩餘比 ${f(sellFrac === null ? null : sellFrac * 100, 1)}%  o2c ${f(avg(list.map((s) => s.o2c)))}%  c2c ${f(avg(list.map((s) => s.c2c)))}%`);
};

const buys = samples.filter((s) => s.side === 'buy' && s.today > 0);
const sells = samples.filter((s) => s.side === 'sell' && s.today < 0);
console.log(`\n樣本：大買 ${buys.length}、大賣 ${sells.length}（${from}～${to}）\n`);

console.log('【1】大買：剩餘張數占當日成交量（rem5 ÷ 量）分組');
for (const [lo, hi] of [[-Infinity, 0], [0, 2], [2, 5], [5, 10], [10, Infinity]]) {
  row(`  rem5/量 ${lo}～${hi}%`, buys.filter((s) => { const r = (s.rem5 / s.volLots) * 100; return r > lo && r <= hi; }));
}

console.log('\n【2】大買：當天淨買相同級距下，D 以前留下的庫存（prior）有沒有差');
for (const [lo, hi] of [[0, 2], [2, 5], [5, Infinity]]) {
  const g = buys.filter((s) => { const r = (s.today / s.volLots) * 100; return r > lo && r <= hi; });
  row(`  今天淨買 ${lo}～${hi}%、prior ≤ 0`, g.filter((s) => s.prior <= 0));
  row(`  今天淨買 ${lo}～${hi}%、prior > 0`, g.filter((s) => s.prior > 0));
}

console.log('\n【3】大買且當天大漲（≥6%，接近清單候選）：剩餘多寡');
const hot = buys.filter((s) => s.changePct >= 6);
const med = hot.map((s) => s.rem5 / s.volLots).sort((a, b) => a - b)[Math.floor(hot.length / 2)] ?? 0;
row(`  rem5/量 ≤ 中位數 ${f(med * 100, 1)}%`, hot.filter((s) => s.rem5 / s.volLots <= med));
row(`  rem5/量 > 中位數`, hot.filter((s) => s.rem5 / s.volLots > med));

console.log('\n【4】大賣：剩餘張數（負＝賣超累積）分組');
for (const [lo, hi] of [[-Infinity, -10], [-10, -5], [-5, -2], [-2, 0], [0, Infinity]]) {
  row(`  rem5/量 ${lo}～${hi}%`, sells.filter((s) => { const r = (s.rem5 / s.volLots) * 100; return r > lo && r <= hi; }));
}

// 相關係數
const corr = (xs, ys) => {
  const mx = avg(xs); const my = avg(ys);
  const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
  const den = Math.sqrt(xs.reduce((s, x) => s + (x - mx) ** 2, 0) * ys.reduce((s, y) => s + (y - my) ** 2, 0));
  return den ? num / den : null;
};
const all = [...buys, ...sells];
console.log('\n【5】相關係數（全部樣本）');
console.log(`  隔天分點淨買賣／量 vs 今天淨買／量：${f(corr(all.map((s) => s.today / s.volLots), all.map((s) => s.next / s.volLots)), 3)}`);
console.log(`  隔天分點淨買賣／量 vs rem5／量：      ${f(corr(all.map((s) => s.rem5 / s.volLots), all.map((s) => s.next / s.volLots)), 3)}`);
console.log(`  隔天 o2c vs 今天淨買／量：${f(corr(all.map((s) => s.today / s.volLots), all.map((s) => s.o2c)), 3)}`);
console.log(`  隔天 o2c vs rem5／量：    ${f(corr(all.map((s) => s.rem5 / s.volLots), all.map((s) => s.o2c)), 3)}`);
console.log(`  隔天 o2c vs prior／量：   ${f(corr(all.map((s) => s.prior / s.volLots), all.map((s) => s.o2c)), 3)}`);
