import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  badgesOf, circled, conditionMap, filterBy, fmtLots, fmtNetLots, fmtPct, fmtPrice, instText, pickDate, tone, trackReturnText,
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

test('法人文字', () => {
  const p = day.picks.find((x) => x.code === '2480');
  assert.equal(instText(p).label, '投信連 3 天買');
  assert.equal(instText(p).detail, '近 3 天：投信 +1,725 張、外資 −2,293 張');
  assert.equal(instText({ inst: null }).has, false);
  assert.equal(instText({ inst: 'both' }, 3).label, '投信、外資都連 3 天買');
});

test('篩選：範例資料每個條件的數量跟 counts 一致', () => {
  for (const id of Object.keys(day.counts)) assert.equal(filterBy(day.picks, id).length, day.counts[id], id);
  assert.equal(filterBy(day.picks, 'all').length, day.count);
});

test('追蹤：報酬欄文字依狀態', () => {
  assert.equal(trackReturnText({ status: 'waiting', returnPct: null }), '—');
  assert.equal(trackReturnText({ status: 'holding', returnPct: -0.6 }), '目前 −0.60%');
  assert.equal(trackReturnText({ status: 'exited', returnPct: 3.2 }), '+3.20%');
  assert.equal(trackReturnText({ status: 'exited', exitReason: 'stop', returnPct: -10.8 }), '−10.80%（停損）');
  assert.equal(trackReturnText({ status: 'missed', returnPct: null }), '—');
  assert.ok(track.rows.every((r) => ['waiting', 'holding', 'exited'].includes(r.status)));
});

test('pickDate：網址指定且存在就用，否則最新', () => {
  const dates = ['2026-12-29', '2026-12-30', '2026-12-31'];
  assert.equal(pickDate(dates, '2026-12-30', '2026-12-31'), '2026-12-30');
  assert.equal(pickDate(dates, '2025-01-01', '2026-12-31'), '2026-12-31');
  assert.equal(pickDate(dates, null, null), '2026-12-31');
  assert.equal(pickDate([], null, null), null);
});

test('重點：最強條件、新出現、一句話、離出場線', async () => {
  const { bestCondition, isNewPick, headline, gapInfo, stopText, conditionMap } = await import('../../src/surge/lib/view.js');
  const cmap = conditionMap([{ id: 'limitUp', no: 1, name: '強勢連板' }, { id: 'breakout', no: 3, name: '多頭突破' }]);
  const p = { conditions: ['breakout', 'limitUp'], newConditions: ['breakout'], limitUps10: 3, volRatio: 7.17, inst: null, trustNet3: 0, foreignNet3: -5, exitLine: 42.99, exitGapPct: 16.2 };
  assert.equal(bestCondition(p, cmap).id, 'limitUp');
  assert.equal(isNewPick(p), true);
  assert.equal(isNewPick({ ...p, newConditions: [] }), false);
  assert.equal(headline(p), '10 天 3 根漲停・量是平常 7.2 倍・法人沒有連買');
  assert.equal(headline({ ...p, limitUps10: 1, volRatio: 12.4, inst: 'trust' }), '量是平常 12 倍・投信連 3 天買');
  assert.equal(gapInfo(p).level, 'high');
  assert.equal(gapInfo(p).label, '離 10 日線 16.2%');
  assert.equal(gapInfo({ ...p, exitGapPct: 5 }).level, 'low');
  assert.equal(gapInfo({ ...p, exitGapPct: 12 }).level, 'mid');
  assert.equal(gapInfo({ ...p, exitLine: null }).level, 'unknown');
  assert.equal(stopText({ close: 100 }), '收盤跌破買進價 −10% 就賣（以今天收盤估約 90 元）');
});

test('處置股、注意股標記', async () => {
  const { marketFlags } = await import('../../src/surge/lib/view.js');
  assert.deepEqual(marketFlags({ disposal: { from: '2026-12-30', to: '2027-01-06' }, attention: true }, '2026-12-31').map((f) => f.label), ['處置中 12/30～1/06']);
  assert.deepEqual(marketFlags({ disposal: { from: '2027-01-02', to: '2027-01-08' } }, '2026-12-31').map((f) => f.label), ['1/02 起處置']);
  assert.deepEqual(marketFlags({ attention: true, disposal: null }, '2026-12-31').map((f) => f.kind), ['attention']);
  assert.deepEqual(marketFlags({}, '2026-12-31'), []);
});

test('卡片結論：可以追／優勢小／別追', async () => {
  const { verdictOf } = await import('../../src/surge/lib/view.js');
  const cfg = JSON.parse(readFileSync(new URL('../../config/surge.json', import.meta.url), 'utf8'));
  const v = cfg.verdicts;
  const lu = { conditions: ['limitUp'], limitUps10: 2, exitGapPct: 10 };
  assert.equal(verdictOf(lu, v).id, 'chase');
  assert.equal(verdictOf({ ...lu, exitGapPct: 18 }, v).id, 'weak');
  assert.equal(verdictOf({ ...lu, limitUps10: 4 }, v).id, 'skip');
  // 處置股不影響結論，只加警示
  assert.equal(verdictOf({ ...lu, disposal: { from: '2026-12-30', to: '2027-01-06' } }, v).id, 'chase');
  assert.equal(verdictOf({ conditions: ['breakout'], limitUps10: 1, exitGapPct: 5 }, v).id, 'weak');
  assert.equal(verdictOf({ conditions: ['breakout'], limitUps10: 1, exitGapPct: 5 }, v).label, '優勢小');
});

test('richText：先跳脫再轉粗體', async () => {
  const { richText } = await import('../../src/surge/lib/view.js');
  assert.equal(richText('**2～3 根**漲停'), '<strong>2～3 根</strong>漲停');
  assert.equal(richText('<b>x</b> **a** & **b**'), '&lt;b&gt;x&lt;/b&gt; <strong>a</strong> &amp; <strong>b</strong>');
  assert.equal(richText(), '');
});
