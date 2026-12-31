import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeries, buildTrack, evaluate, flagsFromStocks, follow, scanDay } from '../../netlify/functions/lib/surge/scan.mjs';
import { runSurge, surgeKeys } from '../../netlify/functions/lib/surge/run.mjs';
import { keys, memoryStore } from '../../netlify/functions/lib/nextday/store.mjs';
import config from '../../config/surge.json' with { type: 'json' };

const FIELDS = ['close', 'high', 'low', 'volume', 'trustNet', 'foreignNet', 'marginBal', 'shortBal', 'changePct'];
const dateOf = (k) => {
  const d = new Date(Date.UTC(2026, 0, 1) + k * 86400000);
  return d.toISOString().slice(0, 10);
};

/** bars: [{ close, volume?, trustNet?, foreignNet?, changePct? }] → liteDays（一檔 code）。 */
function liteDaysOf(bars, code = '2330') {
  return bars.map((b, k) => {
    const prev = bars[k - 1]?.close;
    const chg = b.changePct ?? (prev ? Math.round((b.close / prev - 1) * 10000) / 100 : 0);
    const row = [b.close, b.high ?? b.close, b.low ?? b.close, b.volume ?? 1_000_000, b.trustNet ?? 0, b.foreignNet ?? 0, 0, 0, chg];
    return { date: dateOf(k), lite: { fields: FIELDS, rows: { [code]: row } } };
  });
}
/** 緩漲 n 天（每天 +0.2%），量 1,000 張。 */
const rising = (n, start = 100) => Array.from({ length: n }, (_, k) => ({ close: Math.round(start * 1.002 ** k * 100) / 100 }));

test('buildSeries：除權息當天價格跳動不影響還原價', () => {
  const bars = [{ close: 100 }, { close: 101 }, { close: 91, changePct: 0 }, { close: 92 }];
  const s = buildSeries(liteDaysOf(bars)).get('2330');
  assert.equal(Math.round(s[2].a * 100) / 100, 101);
  assert.ok(s[3].a > s[2].a);
  // 非普通股（ETF）不收
  assert.equal(buildSeries(liteDaysOf(bars, '0050')).size, 0);
});

test('evaluate：多頭突破、法人買、強勢連板、成交量不足', () => {
  const base = rising(70);
  const last = base.at(-1).close;
  // 放量突破
  const s1 = buildSeries(liteDaysOf([...base, { close: last * 1.05, volume: 3_000_000 }])).get('2330');
  assert.deepEqual(evaluate(s1, 70, config).conditions, ['breakout']);
  // 量不到 2 倍不算
  const s2 = buildSeries(liteDaysOf([...base, { close: last * 1.05, volume: 1_500_000 }])).get('2330');
  assert.deepEqual(evaluate(s2, 70, config).conditions, []);
  // 投信連 3 天買 → 多一個條件
  const inst = base.map((b, k) => (k >= 68 ? { ...b, trustNet: 50_000 } : b));
  const s3 = buildSeries(liteDaysOf([...inst, { close: last * 1.05, volume: 3_000_000, trustNet: 50_000 }])).get('2330');
  assert.deepEqual(evaluate(s3, 70, config).conditions, ['breakoutInst', 'breakout']);
  // 10 天內 2 根漲停
  const lu = [...base, { close: last * 1.1, volume: 3_000_000 }, { close: last * 1.1 }, { close: last * 1.21, volume: 3_000_000 }];
  const s4 = buildSeries(liteDaysOf(lu)).get('2330');
  assert.ok(evaluate(s4, 72, config).conditions.includes('limitUp'));
  assert.equal(evaluate(s4, 72, config).m.limitUps, 2);
  // 均量 < 500 張 → 不看
  const thin = base.map((b) => ({ ...b, volume: 300_000 }));
  const s5 = buildSeries(liteDaysOf([...thin, { close: last * 1.05, volume: 3_000_000 }])).get('2330');
  assert.equal(evaluate(s5, 70, config), null);
  // 不滿 60 天 → 不看
  assert.equal(evaluate(s1, 50, config), null);
});

test('scanDay：連兩天符合，第二天不算新出現；出場線是 10 日線', () => {
  const base = rising(70);
  const last = base.at(-1).close;
  const bars = [...base, { close: last * 1.05, volume: 3_000_000 }, { close: last * 1.1, volume: 3_000_000 }];
  const S = buildSeries(liteDaysOf(bars));
  const names = new Map([['2330', { name: '台積電', market: 'TWSE' }]]);
  const d1 = scanDay(S, dateOf(70), names, config);
  const d2 = scanDay(S, dateOf(71), names, config);
  assert.equal(d1.count, 1);
  assert.deepEqual(d1.picks[0].newConditions, ['breakout']);
  assert.deepEqual(d2.picks[0].newConditions, []);
  assert.equal(d1.picks[0].name, '台積電');
  assert.equal(d1.picks[0].volRatio, 3);
  const s = S.get('2330');
  const m10 = s.slice(61, 71).reduce((t, d) => t + d.a, 0) / 10;
  // 出場線用還原價的 10 日線，換回當天原始價位
  assert.equal(d1.picks[0].exitLine, Math.round(((m10 * s[70].close) / s[70].a) * 100) / 100);
  assert.equal(d1.counts.breakout, 1);
});

test('follow：隔天收盤買、第 10 天收盤賣、跌 10% 停損、鎖漲停買不到、扣成本', () => {
  const base = rising(70);
  const s = buildSeries(liteDaysOf(base)).get('2330');
  // 訊號是最後一天 → 還沒買進
  assert.equal(follow(s, dateOf(69), config).status, 'waiting');
  // 一路緩漲 → 第 10 天收盤賣
  const long = buildSeries(liteDaysOf(rising(100))).get('2330');
  const r = follow(long, dateOf(60), config);
  assert.equal(r.status, 'exited');
  assert.equal(r.exitReason, 'time');
  assert.equal(r.entryDate, dateOf(61));
  assert.equal(r.exitDate, dateOf(71));
  assert.equal(r.days, 10);
  const expected = (long[71].a / long[61].a - 1) * 100 - config.exit.costPct;
  assert.equal(r.returnPct, Math.round(expected * 100) / 100);
  // 買進後第 3 天收盤跌 10% 以上 → 當天停損
  const drop = [...rising(64), { close: 90 }, { close: 90 }];
  const s2 = buildSeries(liteDaysOf(drop)).get('2330');
  const r2 = follow(s2, dateOf(61), config);
  assert.equal(r2.exitReason, 'stop');
  assert.equal(r2.exitDate, dateOf(64));
  assert.ok(r2.returnPct < -10);
  // 跌 5% 不停損，未滿 10 天 → 持有中
  const dip = [...rising(64), { close: 0.95 * rising(64).at(-1).close }];
  const r3 = follow(buildSeries(liteDaysOf(dip)).get('2330'), dateOf(61), config);
  assert.equal(r3.status, 'holding');
  assert.equal(r3.exitDate, null);
  // 隔天收盤鎖漲停 → 買不到
  const lock = [...rising(62), { close: 110, high: 110, changePct: 9.9 }, { close: 111 }];
  const r4 = follow(buildSeries(liteDaysOf(lock)).get('2330'), dateOf(61), config);
  assert.equal(r4.status, 'missed');
  assert.equal(r4.entryDate, null);
});

test('buildTrack：只追蹤新出現的條件，統計已出場的', () => {
  const S = buildSeries(liteDaysOf(rising(100)));
  const docs = [
    { date: dateOf(60), picks: [{ code: '2330', name: 'x', close: 1, newConditions: ['breakout'] }] },
    { date: dateOf(61), picks: [{ code: '2330', name: 'x', close: 1, newConditions: [] }] },
  ];
  const t = buildTrack(docs, S, config);
  assert.equal(t.rows.length, 1);
  assert.equal(t.summary.breakout.exited, 1);
  assert.equal(t.summary.limitUp.exited, 0);
});

test('runSurge：寫當天清單、索引、追蹤；非交易日不動作；標記隔日沖清單', async () => {
  const store = memoryStore();
  const base = rising(80);
  const last = base.at(-1).close;
  const days = liteDaysOf([...base, { close: last * 1.05, volume: 3_000_000 }]);
  const dates = {};
  for (const { date, lite } of days) {
    dates[date] = { tradingDay: true };
    await store.setJSON(keys.lite(date), lite);
  }
  const date = days.at(-1).date;
  await store.setJSON(keys.index, { dates });
  await store.setJSON(keys.companies, { list: [{ code: '2330', name: '台積電', market: 'TWSE' }] });
  await store.setJSON(keys.signals(date), { signals: [{ code: '2330' }] });
  await store.setJSON(keys.stocks(date), [{ code: '2330', attention: true, disposal: [{ from: date, to: '2099-01-01' }] }]);
  const r = await runSurge(date, { store, config, now: new Date('2026-12-31T11:00:00Z') });
  assert.equal(r.count, 1);
  const doc = await store.get(surgeKeys.day(date), { type: 'json' });
  assert.equal(doc.picks[0].onNextday, true);
  assert.equal(doc.picks[0].attention, true);
  assert.deepEqual(doc.picks[0].disposal, { from: date, to: '2099-01-01' });
  assert.equal(doc.picks[0].name, '台積電');
  const idx = await store.get(surgeKeys.index, { type: 'json' });
  assert.deepEqual(idx.dates, [date]);
  const track = await store.get(surgeKeys.track, { type: 'json' });
  assert.equal(track.rows[0].status, 'waiting');
  // 隔天沒有收集紀錄 → 不動作
  const skip = await runSurge(dateOf(200), { store, config });
  assert.ok(skip.skipped);
});

test('flagsFromStocks：處置取當天那一段，沒有就取即將開始的；資料缺是 null', () => {
  const m = flagsFromStocks([
    { code: 'A', attention: true, disposal: [{ from: '2027-01-10', to: '2027-01-20' }, { from: '2026-12-30', to: '2027-01-06' }] },
    { code: 'B', attention: false, disposal: [{ from: '2027-01-02', to: '2027-01-08' }] },
    { code: 'C', attention: null, disposal: null },
  ], '2026-12-31');
  assert.deepEqual(m.get('A'), { attention: true, disposal: { from: '2026-12-30', to: '2027-01-06' } });
  assert.deepEqual(m.get('B').disposal, { from: '2027-01-02', to: '2027-01-08' });
  assert.deepEqual(m.get('C'), { attention: null, disposal: null });
});
