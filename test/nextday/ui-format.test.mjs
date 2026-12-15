import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MISSING, POSITION_TAG, STRATEGY_ICON, changeTone, flagHint, scoreTone, flagTone, fmtTaipeiClock, fmtAmtK, fmtFactorScore, fmtInt, fmtPct, fmtPrice, fmtRange, fmtRate, fmtScore,
  fmtTaipeiTime, marketStateLabel, positionLabel, riskLabel, topRiskFactors,
} from '../../src/nextday/lib/format.js';
import { entryPrices, factorEmphasis, keyFactors, nextLimitUp, roundTick } from '../../src/nextday/lib/format.js';

test('缺值一律顯示「—」，不當 0', () => {
  for (const fn of [fmtScore, fmtPct, fmtRate, fmtInt, fmtPrice, fmtAmtK, fmtRange]) {
    assert.equal(fn(null), MISSING);
    assert.equal(fn(undefined), MISSING);
  }
  assert.equal(fmtScore(NaN), MISSING);
});

test('分數與百分比', () => {
  assert.equal(fmtScore(62.5), '62.5');
  assert.equal(fmtScore(0), '0.0');
  assert.equal(fmtPct(0.79), '+0.79%');
  assert.equal(fmtPct(-1.25), '-1.25%');
  assert.equal(fmtPct(62.1, { digits: 1, sign: false }), '62.1%');
  assert.equal(fmtRate(0.72), '72%');
});

test('整數、價格、金額（仟元）', () => {
  assert.equal(fmtInt(242421), '242,421');
  assert.equal(fmtInt(1615, { sign: true }), '+1,615');
  assert.equal(fmtInt(-500, { sign: true }), '-500');
  assert.equal(fmtPrice(70.9), '70.9');
  assert.equal(fmtPrice(318.5), '318.5');
  assert.equal(fmtAmtK(830000), '8.30 億');
  assert.equal(fmtAmtK(30000), '3,000 萬');
  assert.equal(fmtAmtK(-84000, { sign: true }), '−8,400 萬');
  assert.equal(fmtAmtK(100000, { sign: true }), '+1.00 億');
});

test('漲跌色調（台股漲紅跌綠由元件對應）', () => {
  assert.equal(changeTone(1), 'up');
  assert.equal(changeTone(-1), 'down');
  assert.equal(changeTone(0), 'flat');
  assert.equal(changeTone(null), 'flat');
});

test('標籤', () => {
  assert.equal(marketStateLabel('bearish'), '偏空');
  assert.equal(marketStateLabel('x'), '未知');
  assert.equal(riskLabel('high'), '高');
  assert.equal(positionLabel('full'), '全倉');
  assert.equal(positionLabel('half'), '半倉');
  assert.equal(positionLabel('none'), '不做');
  assert.equal(flagTone('樣本不足'), 'data');
  assert.equal(flagTone('注意股'), 'risk');
});

test('因子得分與開盤區間', () => {
  assert.equal(fmtFactorScore({ score: 27, max: 30, missing: false }), '27 / 30');
  assert.equal(fmtFactorScore({ score: 12.5, max: 25, missing: false }), '12.5 / 25');
  assert.equal(fmtFactorScore({ score: null, max: 20, missing: true }), '缺 / 20');
  assert.equal(fmtFactorScore({ score: 0, max: 0, missing: false }), '不計');
  assert.equal(fmtRange([-1, 3]), '−1% ～ +3%');
  assert.equal(fmtRange([2, 6]), '+2% ～ +6%');
  assert.equal(fmtRange([1]), MISSING);
});

test('主要風險因子：依得分占滿分比例，略過缺值與 0 分', () => {
  const f = [
    { label: '當沖率', score: 20, max: 25, missing: false },
    { label: '振幅', score: 20, max: 20, missing: false },
    { label: '注意股', score: 0, max: 10, missing: false },
    { label: '缺', score: null, max: 10, missing: true },
    { label: '金額', score: 5, max: 10, missing: false },
  ];
  assert.deepEqual(topRiskFactors(f), ['振幅', '當沖率']);
  assert.deepEqual(topRiskFactors(undefined), []);
});

test('台北時間', () => {
  assert.equal(fmtTaipeiTime('2026-12-10T14:45:00.000Z'), '12-10 22:45');
  assert.equal(fmtTaipeiTime('2026-12-10T16:30:00.000Z'), '12-11 00:30');
  assert.equal(fmtTaipeiTime(null), MISSING);
  assert.equal(fmtTaipeiTime('bad'), MISSING);
});

test('旗標白話說明', () => {
  assert.match(flagHint('試行門檻'), /放空門檻試行中.*保守看待/);
  assert.equal(flagTone('試行門檻'), 'risk');
  assert.equal(flagHint('不存在的旗標'), null);
});

test('「更新」旗標與 20:45 時間', () => {
  assert.equal(flagTone('更新'), 'info');
  assert.match(flagHint('更新'), /18:45 時資料不足，20:45 補齊資料後重算過，以最新內容為準/);
  assert.match(flagHint('補算'), /18:45 之後才出現的候選股（20:45 或 22:45 加入）/);
  assert.equal(fmtTaipeiClock('2026-12-11T12:45:00.000Z'), '20:45');
  assert.equal(fmtTaipeiClock('2026-12-11T14:45:00Z'), '22:45');
  assert.equal(fmtTaipeiClock(null), '—');
});

test('分數塊上色：門檻來自設定檔，不寫死', () => {
  const labels = { supportHigh: 50, s2PressureMin: 60, pressureHigh: 70 };
  assert.equal(scoreTone('support', 50, { labels }), 'good');
  assert.equal(scoreTone('support', 49.9, { labels }), 'warn');
  assert.equal(scoreTone('pressure', 59.9, { labels }), 'good');
  assert.equal(scoreTone('pressure', 60, { labels }), 'warn');
  assert.equal(scoreTone('pressure', 70, { labels }), 'danger');
  // 換門檻就跟著變
  assert.equal(scoreTone('support', 55, { labels: { supportHigh: 60 } }), 'warn');
  assert.equal(scoreTone('pressure', 65, { labels: { pressureHigh: 65 } }), 'danger');
  // 風險直接看訊號的 riskLevel
  assert.equal(scoreTone('risk', 10, { riskLevel: 'low' }), 'good');
  assert.equal(scoreTone('risk', 50, { riskLevel: 'medium' }), 'warn');
  assert.equal(scoreTone('risk', 80, { riskLevel: 'high' }), 'danger');
  // 沒有設定檔或缺值時不上色
  assert.equal(scoreTone('support', 80, {}), null);
  assert.equal(scoreTone('pressure', null, { labels }), null);
  assert.equal(scoreTone('risk', 10, {}), null);
});

test('部位與策略圖示：全倉不用綠色', () => {
  assert.deepEqual(POSITION_TAG.full, { severity: 'info', icon: 'pi pi-check' });
  assert.equal(POSITION_TAG.half.severity, 'warn');
  assert.deepEqual(POSITION_TAG.none, { severity: 'secondary', icon: 'pi pi-ban' });
  assert.ok(!Object.values(POSITION_TAG).some((t) => t.severity === 'success'));
  assert.equal(STRATEGY_ICON.S1, 'pi pi-arrow-up');
  assert.equal(STRATEGY_ICON.S2, 'pi pi-arrow-down');
  assert.equal(STRATEGY_ICON.NONE, undefined);
});

test('進場條件換成實際價格（小白看價位）', () => {
  assert.equal(roundTick(21.0975, 'up'), 21.1);
  assert.equal(roundTick(23.055, 'down'), 23.05);
  assert.equal(nextLimitUp(21.75), 23.9);
  assert.equal(nextLimitUp(64.6), 71);
  const long = entryPrices({ close: 21.75, entry: { side: 'long', openRangePct: [-1, 3], skipIfOpenAbovePct: 6, stopLoss: '跌破當日低點或虧 3%，先到者' } });
  assert.deepEqual(long, { side: 'long', openLo: 21.55, openHi: 22.4, skipAbove: 23.05, limitUp: 23.9, stopPct: 3, stopExample: { entry: 21.75, stop: 21.1 } });
  const short = entryPrices({ close: 91.9, entry: { side: 'short', openRangePct: [2, 6], skipIfOpenAbovePct: 6, stopLoss: '過當日高點或虧 3%，先到者' } });
  assert.deepEqual(short.stopExample, { entry: 91.9, stop: 94.6 });
  assert.equal(entryPrices({ close: 10, entry: null }), null);
});

test('因子表主因：得分 ≥ 滿分一半', () => {
  const fs = [
    { label: 'A', score: 6, max: 30 },
    { label: 'B', score: 20, max: 30 },
    { label: 'C', score: 10, max: 10 },
    { label: 'D', score: 0, max: 10 },
    { label: 'E', score: null, max: 10, missing: true },
  ];
  assert.deepEqual(fs.map(factorEmphasis), [null, 'key', 'key', 'zero', null]);
  assert.deepEqual(keyFactors(fs), ['C', 'B']);
});
