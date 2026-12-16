import test from 'node:test';
import assert from 'node:assert/strict';
import { ATR_FORMULA_VERSION, WATCH_VERSION, analyzeStock, atr, atrPlan, branchLabel, streak } from '../../netlify/functions/lib/nextday/watch.mjs';
import config from '../../config/nextday.json' with { type: 'json' };

// 產生 25 日序列：收盤由 start 每日 +step，最後一日可覆寫
function series(n, { start = 100, step = 1, volume = 1_000_000, trustNet = 0, foreignNet = 0, marginBal = 1000 } = {}) {
  return Array.from({ length: n }, (_, k) => {
    const close = start + step * k;
    return { date: `2026-11-${String(k + 1).padStart(2, '0')}`, close, high: close + 1, low: close - 1, volume, trustNet, foreignNet, marginBal, shortBal: 10, changePct: k ? (step / (close - step)) * 100 : 0 };
  });
}
const stockFrom = (s, extra = {}) => {
  const t = s.at(-1);
  return {
    code: '9999', name: '測試', market: 'TWSE', industry: '電子', open: t.close, high: t.high, low: t.low, close: t.close,
    prevClose: s.at(-2).close, changePct: t.changePct, volume: t.volume, value: 5e8, dayTradeShares: 100_000,
    foreignNet: t.foreignNet, trustNet: t.trustNet, marginBal: t.marginBal, marginPrevBal: s.at(-2).marginBal, shortBal: 10,
    attention: false, disposal: [], dayTradeEligible: true, suspendShortFirst: false, ...extra,
  };
};

test('streak：連買為正、連賣為負', () => {
  assert.equal(streak([1, -2, 3, 4, 5]), 3);
  assert.equal(streak([5, -1, -2]), -2);
  assert.equal(streak([1, 0]), 0);
  assert.equal(streak([1, null]), null);
});

test('branchLabel：缺的一項用收盤價換算標「約」', () => {
  assert.equal(branchLabel({ netLots: 345, netAmtK: null }, 21.5), '345 張／約 742 萬');
  assert.equal(branchLabel({ netLots: null, netAmtK: -62065 }, 100), '約 621 張／6,207 萬');
  assert.equal(branchLabel({ netLots: null, netAmtK: null }, 100), null);
});

test('多頭＋投信連買 → 偏強，標籤與重點正確', () => {
  const s = series(25, { trustNet: 500_000 });
  const r = analyzeStock({ stock: stockFrom(s), series: s, market: { state: 'bullish' }, tradeDate: '2026-11-26' }, config);
  assert.equal(r.trend.tone, 'good');
  assert.equal(r.chips.trustStreak, 25);
  assert.equal(r.summary.tone, 'good');
  assert.match(r.summary.text, /^偏強/);
  assert.ok(r.badges.some((b) => b.text === '投信連買 25 天'));
  assert.ok(r.points.some((p) => p.topic === '趨勢' && /月線/.test(p.text)));
  assert.equal(r.nextday.inList, false);
  assert.ok(['low', 'medium', 'high'].includes(r.nextday.riskLevel));
});

test('空頭＋外資連賣＋大盤偏空 → 偏弱，結論提醒大盤', () => {
  const s = series(25, { start: 200, step: -2, foreignNet: -800_000 });
  const r = analyzeStock({ stock: stockFrom(s), series: s, market: { state: 'bearish' }, tradeDate: '2026-11-26' }, config);
  assert.equal(r.summary.tone, 'bad');
  assert.match(r.summary.text, /大盤偏空/);
  assert.ok(r.points.some((p) => p.tone === 'bad' && /外資連續賣超/.test(p.text)));
});

test('警示：注意股、不能當沖、千金股都列出並放在標籤最前面', () => {
  const s = series(25, { start: 1100 });
  const r = analyzeStock({ stock: stockFrom(s, { attention: true, dayTradeEligible: false }), series: s, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(r.warnings.map((w) => w.text), ['注意股', '不能當沖', '千金股']);
  assert.deepEqual(r.badges.map((b) => b.text), ['注意股', '不能當沖', '千金股']);
});

test('在隔日沖清單：沿用訊號的策略、部位與趨勢標籤', () => {
  const s = series(25);
  const signal = { strategy: 'S1', label: '偏多觀察', position: 'half', risk: 45, riskLevel: 'medium', factors: { risk: [{ label: '當沖率', score: 25, max: 25 }] }, trendTags: [] };
  const r = analyzeStock({ stock: stockFrom(s), series: s, signal, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(r.nextday, { inList: true, strategy: 'S1', label: '偏多觀察', position: 'half', riskScore: 45, riskLevel: 'medium', riskReasons: ['當沖率'] });
  assert.ok(r.badges.some((b) => b.text === '隔日沖：偏多觀察'));
});

test('分點：只點名買進的分點會有隔天賣壓', () => {
  const s = series(25);
  const rows = [{ branchName: '美林', netLots: 500, netAmtK: 60000 }, { branchName: '摩根大通', netLots: -200, netAmtK: -24000 }];
  const r = analyzeStock({ stock: stockFrom(s), series: s, branchRows: rows, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(r.branches.map((b) => `${b.name}${b.verb}`), ['美林買', '摩根大通賣']);
  const p = r.points.find((x) => x.topic === '分點');
  assert.equal(p.tone, 'warn');
  assert.match(p.text, /其中買進的美林習慣隔天就賣出/);
});

// ---------- 2026-12-17 從 sss 收進來：ATR 參考價、注意／處置未知、資料狀態 ----------

test('atr：每天最高−最低＝2、無跳空 → ATR14＝2；不足 15 天回 null', () => {
  const s = series(20);
  assert.equal(atr(s), 2);
  assert.equal(atr(s.slice(-14)), null);
});

test('atr：跳空時用「和前一天收盤的距離」算真實波動', () => {
  const s = series(15, { step: 0 }); // 每天收盤 100、高 101、低 99
  s[14] = { ...s[14], close: 110, high: 111, low: 109 }; // 最後一天跳空 10 元
  // 前 13 天真實波動 2，最後一天 max(2, |111−100|, |109−100|) = 11
  assert.equal(atr(s), (13 * 2 + 11) / 14);
});

test('atr：中間缺一天最高價 → null（不拿殘缺資料硬算）', () => {
  const s = series(20);
  s[15] = { ...s[15], high: null };
  assert.equal(atr(s), null);
});

test('atrPlan：停損＝收盤−1.5×ATR、停利＝收盤+3×ATR、風險報酬 1：2，並帶公式版本', () => {
  const s = series(20);
  const close = s.at(-1).close; // 119
  const p = atrPlan(s, close);
  assert.equal(p.available, true);
  assert.equal(p.atr14, 2);
  assert.equal(p.stopLoss, close - 3);
  assert.equal(p.takeProfit, close + 6);
  assert.equal(p.riskReward, 2);
  assert.equal(p.formulaVersion, ATR_FORMULA_VERSION);
  const short = atrPlan(s.slice(-10), close);
  assert.equal(short.available, false);
  assert.match(short.reason, /資料不足/);
});

test('注意／處置來源失敗（null）→ 標示未知，不當成「沒有」，也不列入警示標籤', () => {
  const s = series(25);
  const r = analyzeStock({ stock: stockFrom(s, { attention: null, disposal: null }), series: s, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(r.riskData, { attention: null, disposal: null });
  assert.ok(r.points.some((p) => p.topic === '警示' && /狀態未知（不代表沒有）/.test(p.text)));
  assert.ok(!r.badges.some((b) => /注意股|處置股/.test(b.text)));
  assert.ok(r.dataStatus.unknowns.includes('注意股資料'));
  assert.ok(r.dataStatus.unknowns.includes('處置股資料'));
  assert.equal(r.dataStatus.quality, 'partial');
});

test('處置股：T+1 在處置期間 → 警示；資料齊全時 dataStatus 為 complete 並帶版本與日期', () => {
  const s = series(25);
  const r = analyzeStock({ stock: stockFrom(s, { date: '2026-11-25', disposal: [{ from: '2026-11-20', to: '2026-12-03' }] }), series: s, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(r.riskData, { attention: false, disposal: true });
  assert.ok(r.warnings.some((w) => w.text === '處置股'));
  assert.match(r.atrPlan.note, /處置/);

  const ok = analyzeStock({ stock: stockFrom(s, { date: '2026-11-25' }), series: s, market: {}, tradeDate: '2026-11-26' }, config);
  assert.deepEqual(ok.riskData, { attention: false, disposal: false });
  assert.equal(ok.dataStatus.asOf, '2026-11-25');
  assert.equal(ok.dataStatus.analysisVersion, WATCH_VERSION);
  assert.equal(ok.dataStatus.configVersion, config.version);
  assert.equal(ok.dataStatus.quality, 'complete');
  assert.deepEqual(ok.dataStatus.unknowns, []);
});
