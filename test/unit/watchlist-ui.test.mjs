// 主畫面自選股白話分析：api.fetchWatchlistAnalysis 與顯示規則。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WATCHLIST_ANALYSIS_LIMIT, fetchWatchlistAnalysis } from '../../src/services/api.js';
import {
  MISSING, RISK_TEXT, atrMeaning, fmtRevenueK, fmtSignedPct, revenueMeaning, badgeClass, changeClass, fmtChange, fmtNetLots, fmtPriceDiff, fmtShortDate, fmtShortRatio, fmtStreak,
  institutionMeaning, marginMeaning, netTone, nextdayCardUrl, pointsByTopic, priceDiff, shortRatioMeaning, shortRatioTone,
  toneText, trendLines, volumeMeaning,
} from '../../src/utils/watchlistAnalysis.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/watchlist-analysis.json', import.meta.url), 'utf8'));

const mockFetch = (handler) => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const { status = 200, body } = handler(url);
    return { ok: status < 400, status, json: async () => body };
  };
  return calls;
};

test('fetchWatchlistAnalysis：空清單不打 API', async () => {
  const calls = mockFetch(() => ({ body: fixture }));
  const body = await fetchWatchlistAnalysis([]);
  assert.equal(calls.length, 0);
  assert.deepEqual(body.items, []);
});

test('fetchWatchlistAnalysis：去重複、組 codes 參數', async () => {
  const calls = mockFetch(() => ({ body: fixture }));
  const body = await fetchWatchlistAnalysis(['2330', '2603', '2330', ' ']);
  assert.deepEqual(calls, ['/.netlify/functions/watchlist-analysis?codes=2330,2603']);
  assert.equal(body.date, '2026-12-15');
  assert.equal(body.tradeDate, '2026-12-16');
  assert.equal(body.market.label, '偏多');
  assert.equal(body.items.length, 3);
});

test('fetchWatchlistAnalysis：超過 30 檔分批再合併', async () => {
  const codes = Array.from({ length: 65 }, (_, i) => String(1000 + i));
  const calls = mockFetch((url) => {
    const batch = new URL(url, 'http://x').searchParams.get('codes').split(',');
    return { body: { date: 'd', tradeDate: 't', market: null, items: batch.map((code) => ({ code, found: true })) } };
  });
  const body = await fetchWatchlistAnalysis(codes);
  assert.equal(WATCHLIST_ANALYSIS_LIMIT, 30);
  assert.equal(calls.length, 3);
  assert.deepEqual(body.items.map((i) => i.code), codes);
});

test('fetchWatchlistAnalysis：錯誤訊息往上拋', async () => {
  mockFetch(() => ({ status: 500, body: { error: '資料還沒收集' } }));
  await assert.rejects(fetchWatchlistAnalysis(['2330']), /資料還沒收集/);
});

test('顏色：good 紅、bad 綠，和台股漲紅跌綠一致', () => {
  assert.equal(toneText('good'), 'text-surge');
  assert.equal(toneText('bad'), 'text-ebb');
  assert.equal(toneText('warn'), 'text-gold');
  assert.equal(toneText('???'), 'text-paper');
  assert.match(badgeClass('good'), /surge/);
  assert.match(badgeClass('bad'), /ebb/);
  assert.match(badgeClass('warn'), /gold/);
  assert.equal(changeClass(1.2), 'text-surge');
  assert.equal(changeClass(-1.2), 'text-ebb');
  assert.equal(changeClass(0), 'text-mute');
  assert.equal(changeClass(null), 'text-mute');
});

test('漲跌與價差寫法', () => {
  assert.equal(fmtChange(2.356), '▲2.36%');
  assert.equal(fmtChange(-3.18), '▼3.18%');
  assert.equal(fmtChange(0), '0.00%');
  assert.equal(fmtChange(null), MISSING);
  assert.equal(priceDiff(110, 10), 10);
  assert.equal(priceDiff(90, -10), -10);
  assert.equal(priceDiff(null, 1), null);
  assert.equal(priceDiff(2000, -2.44), -50);
  assert.equal(priceDiff(21.5, -3.15), -0.7);
  assert.equal(fmtPriceDiff(25), '漲約 25 元');
  assert.equal(fmtPriceDiff(-5.5), '跌約 5.5 元');
  assert.equal(fmtPriceDiff(0), '平盤');
});

test('買賣超、連買賣天數', () => {
  assert.equal(fmtNetLots(18230), '買超 18,230 張');
  assert.equal(fmtNetLots(-9120), '賣超 9,120 張');
  assert.equal(fmtNetLots(0), '沒有買賣');
  assert.equal(fmtNetLots(null), MISSING);
  assert.equal(netTone(1), 'good');
  assert.equal(netTone(-1), 'bad');
  assert.equal(netTone(null), 'info');
  assert.equal(fmtStreak(4), '連買 4 天');
  assert.equal(fmtStreak(-3), '連賣 3 天');
  assert.equal(fmtStreak(0), '');
  assert.equal(fmtStreak(null), '');
});

test('籌碼「這代表什麼」', () => {
  assert.match(institutionMeaning('foreign', 18230, 4), /在買.*連買 4 天/);
  assert.match(institutionMeaning('foreign', -100, -1), /在賣/);
  assert.doesNotMatch(institutionMeaning('foreign', -100, -1), /連賣/);
  assert.equal(institutionMeaning('trust', null, null), '沒有資料。');
  assert.match(marginMeaning(2210, 12.4), /斷頭/);
  assert.match(marginMeaning(100, 2), /變多/);
  assert.match(marginMeaning(-312, -1.8), /退場/);
  assert.equal(marginMeaning(null, null), '沒有資料。');
  // 今天與 5 天方向相反：不下結論
  assert.match(marginMeaning(245, -5.1), /方向還不明確/);
  assert.match(marginMeaning(-100, 3), /方向還不明確/);
  assert.match(shortRatioMeaning(34.5), /軋空/);
  assert.match(shortRatioMeaning(3.2), /偏低/);
  assert.equal(shortRatioTone(34.5), 'warn');
  assert.equal(shortRatioTone(3.2), 'info');
  assert.equal(fmtShortRatio(34.5), '34.5%（每 100 張融資對 35 張融券）');
  assert.equal(fmtShortRatio(0.1), '0.1%（幾乎沒有融券）');
  assert.equal(fmtShortRatio(null), MISSING);
});

test('量能與趨勢白話', () => {
  const [tsmc, evergreen] = fixture.items;
  assert.match(volumeMeaning(tsmc.volume), /今天成交 48,210 張.*1\.6 倍/);
  assert.match(volumeMeaning(evergreen.volume), /非常熱絡/);
  assert.equal(volumeMeaning(null), '沒有成交量資料。');
  assert.deepEqual(trendLines(tsmc.trend).map((l) => l.tone), ['good', 'good', 'good']);
  assert.deepEqual(trendLines(evergreen.trend).map((l) => l.tone), ['bad', 'bad', 'bad']);
  assert.match(trendLines(tsmc.trend)[0].text, /1,062\.4/);
  assert.deepEqual(trendLines({ above5: null, above20: null, ma20Rising: null }), []);
});

test('風險等級不用紅綠，避免和漲跌混淆', () => {
  for (const level of Object.values(RISK_TEXT)) assert.notEqual(level.tone, 'good');
  for (const level of Object.values(RISK_TEXT)) assert.notEqual(level.tone, 'bad');
});

test('分段、日期、隔天沖連結', () => {
  assert.equal(pointsByTopic(fixture.items[0].points, '籌碼').length, 1);
  assert.deepEqual(pointsByTopic(undefined, '籌碼'), []);
  assert.equal(fmtShortDate('2026-12-16'), '12/16（三）');
  assert.equal(fmtShortDate(null), MISSING);
  assert.equal(nextdayCardUrl('2330'), '/nextday.html#nd-card-2330');
});

// ---------- 2026-12-17 從 sss 收進來：月營收、ATR 參考價的顯示 ----------

test('fmtRevenueK：仟元換成億／萬，缺值顯示 —（不顯示 0）', () => {
  assert.equal(fmtRevenueK(13955298), '139.55 億元');
  assert.equal(fmtRevenueK(261171), '2.61 億元');
  assert.equal(fmtRevenueK(26117), '2,612 萬元');
  assert.equal(fmtRevenueK(null), MISSING);
});

test('fmtSignedPct：正數加 +、負數用 −', () => {
  assert.equal(fmtSignedPct(6.352), '+6.35%');
  assert.equal(fmtSignedPct(-14.68), '−14.68%');
  assert.equal(fmtSignedPct(null), MISSING);
});

test('revenueMeaning：以年增率說明；未知時顯示原因', () => {
  assert.match(revenueMeaning({ status: 'ok', yoyPct: 25 }), /明顯成長/);
  assert.match(revenueMeaning({ status: 'ok', yoyPct: -30 }), /明顯衰退/);
  assert.match(revenueMeaning({ status: 'ok', yoyPct: null }), /缺年增率/);
  assert.equal(revenueMeaning({ status: 'unknown', reason: '逾時' }), '逾時');
});

test('atrMeaning：寫出平均波動、停損停利價；資料不足時顯示原因', () => {
  const text = atrMeaning({ available: true, atr14: 2, atrPct: 1.7, reference: 119, stopLoss: 116, takeProfit: 125, stopMultiple: 1.5, targetMultiple: 3, riskPerShare: 3, rewardPerShare: 6 });
  assert.match(text, /約 2 元/);
  assert.match(text, /116 元/);
  assert.match(text, /125 元/);
  assert.equal(atrMeaning({ available: false, reason: '資料不足' }), '資料不足');
});
