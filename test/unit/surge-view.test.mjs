import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  badgesOf, circled, conditionMap, exitText, filterBy, fmtLots, fmtNetLots, fmtPct, fmtPrice, instText, pickDate, tone, trackReturnText,
} from '../../src/surge/lib/view.js';

const cfg = JSON.parse(readFileSync(new URL('../../config/surge.json', import.meta.url)));
const day = JSON.parse(readFileSync(new URL('../../src/surge/mock/sample-day.json', import.meta.url)));
const track = JSON.parse(readFileSync(new URL('../../src/surge/mock/sample-track.json', import.meta.url)));
const cmap = conditionMap(cfg.conditions);

test('數字格式：百分比用減號、價格千分位、張數', () => {
  assert.equal(fmtPct(9.89), '+9.89%');
  assert.equal(fmtPct(-14.3, 1), '−14.3%');
  assert.equal(fmtPct(-0.001), '0.00%');
  assert.equal(fmtPct(null), '—');
  assert.equal(fmtPrice(1234.5), '1,234.5');
  assert.equal(fmtPrice(210.666), '210.67');
  assert.equal(fmtLots(16471616), '16,472');
  assert.equal(fmtNetLots(-2293), '−2,293 張');
  assert.equal(fmtNetLots(0), '0 張');
  assert.equal(tone(1), 'is-up');
  assert.equal(tone(-1), 'is-down');
  assert.equal(tone(0), '');
  assert.equal(circled(2), '②');
});

test('條件對照：config 三個條件都有編號圈字', () => {
  assert.deepEqual(Object.values(cmap).map((c) => c.mark), ['①', '②', '③']);
});

test('徽章：依編號排序、新／持續', () => {
  const p = { conditions: ['breakout', 'limitUp', 'breakoutInst'], newConditions: ['limitUp'] };
  assert.deepEqual(badgesOf(p, cmap).map((b) => `${b.mark}${b.isNew ? '新' : '持續'}`), ['①新', '②持續', '③持續']);
  assert.deepEqual(badgesOf({ conditions: ['unknown'] }, cmap), []);
});

test('法人與出場線文字', () => {
  const p = day.picks.find((x) => x.code === '2480');
  assert.equal(instText(p).label, '投信連 3 天買');
  assert.equal(instText(p).detail, '近 3 天：投信 +1,725 張、外資 −2,293 張');
  assert.equal(instText({ inst: null }).has, false);
  assert.equal(instText({ inst: 'both' }, 3).label, '投信、外資都連 3 天買');
  assert.equal(exitText(p), '收盤跌破 210.66 元就出場（距離 17.55%）');
  assert.match(exitText({ exitLine: null }), /資料不足/);
});

test('篩選：範例資料每個條件的數量跟 counts 一致', () => {
  for (const id of Object.keys(day.counts)) assert.equal(filterBy(day.picks, id).length, day.counts[id], id);
  assert.equal(filterBy(day.picks, 'all').length, day.count);
});

test('追蹤：報酬欄文字依狀態', () => {
  assert.equal(trackReturnText({ status: 'waiting', returnPct: null }), '—');
  assert.equal(trackReturnText({ status: 'holding', returnPct: -0.6 }), '目前 −0.60%');
  assert.equal(trackReturnText({ status: 'exited', returnPct: 3.2 }), '+3.20%');
  assert.ok(track.rows.every((r) => ['waiting', 'holding', 'exited'].includes(r.status)));
});

test('pickDate：網址指定且存在就用，否則最新', () => {
  const dates = ['2026-12-29', '2026-12-30', '2026-12-31'];
  assert.equal(pickDate(dates, '2026-12-30', '2026-12-31'), '2026-12-30');
  assert.equal(pickDate(dates, '2025-01-01', '2026-12-31'), '2026-12-31');
  assert.equal(pickDate(dates, null, null), '2026-12-31');
  assert.equal(pickDate([], null, null), null);
});
