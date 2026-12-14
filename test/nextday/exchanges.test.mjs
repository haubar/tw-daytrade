// 證交所、櫃買解析（真實樣本 2026-12-11，已裁成少數個股）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as twse from '../../netlify/functions/lib/nextday/sources/twse.mjs';
import * as tpex from '../../netlify/functions/lib/nextday/sources/tpex.mjs';
import { num, toIsoDate } from '../../netlify/functions/lib/nextday/sources/http.mjs';

const fx = (name) => JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8'));
const D = '2026-12-11';

test('num／toIsoDate：缺值回 null，不補 0', () => {
  assert.equal(num('1,234'), 1234);
  assert.equal(num('-14,000'), -14000);
  assert.equal(num(''), null);
  assert.equal(num('--'), null);
  assert.equal(num('X'), null);
  assert.equal(toIsoDate('115/12/11'), '2026-12-11');
  assert.equal(toIsoDate('1151211'), '2026-12-11');
  assert.equal(toIsoDate('20261211'), '2026-12-11');
});

test('MI_INDEX：個股行情、加權指數、漲跌家數', () => {
  const r = twse.parseMiIndex(fx('twse_MI_INDEX_20261211.json'), D);
  const q = r.quotes.find((x) => x.code === '2344');
  assert.deepEqual(q, {
    code: '2344', open: 104, high: 104.5, low: 99.9, close: 101, prevClose: 109,
    changePct: -7.34, volume: 54637298, value: 5555720207, note: null,
  });
  assert.deepEqual(r.taiex, { close: 36814.39, changePct: -5.31 });
  assert.deepEqual(r.breadth, { advancers: 45, limitUp: 4, decliners: 1009, limitDown: 75, unchanged: 24 });
});

test('MI_INDEX：日期不符或無資料丟 NoDataError', () => {
  assert.throws(() => twse.parseMiIndex(fx('twse_MI_INDEX_20261211.json'), '2026-12-10'), { name: 'NoDataError' });
  assert.throws(() => twse.parseMiIndex({ stat: '很抱歉，沒有符合條件的資料!' }, D), { name: 'NoDataError' });
});

test('T86：外資含外資自營商，自營商分自行買賣與避險', () => {
  const m = twse.parseT86(fx('twse_T86_20261211.json'), D);
  assert.deepEqual(m.get('2344'), { foreignNet: 3735377, trustNet: -14000, dealerSelfNet: -94102, dealerHedgeNet: -195836 });
});

test('MI_MARGN：融資融券餘額（張），與富邦 zcn 頁一致', () => {
  const m = twse.parseMargin(fx('twse_MI_MARGN_20261211.json'), D);
  assert.deepEqual(m.get('2344'), { marginPrevBal: 78613, marginBal: 77095, shortPrevBal: 5078, shortBal: 4868 });
});

test('FMTQIK：每日加權收盤', () => {
  const rows = twse.parseFmtqik(fx('twse_FMTQIK_202612.json'));
  assert.deepEqual(rows[0], { date: '2026-12-01', close: 41540.04 });
  assert.ok(rows.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date)));
});

test('處置股：上市與上櫃的處置期間', () => {
  const a = twse.parsePunish(fx('twse_punish_20261111_20261211.json'));
  assert.ok(a.some((x) => x.code === '6213' && x.from === '2026-12-08' && x.to === '2026-12-16'));
  const b = tpex.parseDisposal(fx('tpex_disposal_20261111_20261211.json'));
  assert.deepEqual(b, [{ code: '8155', from: '2026-12-11', to: '2026-12-17' }]);
});

test('公司清單：代號、簡稱、產業別', () => {
  const a = twse.parseCompanies(fx('twse_t187ap03_L_subset.json'));
  assert.deepEqual(a.find((x) => x.code === '2344'), { code: '2344', name: '華邦電', industryCode: '24', market: 'TWSE' });
  const b = tpex.parseCompanies(fx('tpex_t187ap03_O_subset.json'));
  assert.deepEqual(b.find((x) => x.code === '8155'), { code: '8155', name: '博智', industryCode: '28', market: 'TPEx' });
});

test('TPEx 行情：漲跌自帶正負號', () => {
  const rows = tpex.parseQuotes(fx('tpex_dailyQuotes_20261211.json'), D);
  const q = rows.find((x) => x.code === '8155');
  assert.equal(q.close, 156.5);
  assert.equal(q.prevClose, 173.5);
  assert.equal(q.changePct, -9.8);
  assert.equal(q.volume, 743734);
});

test('TPEx 三大法人：依欄位位置取外資合計、投信、自營商自行買賣與避險', () => {
  const m = tpex.parseInsti(fx('tpex_insti_20261211.json'), D);
  assert.deepEqual(m.get('8155'), { foreignNet: 24000, trustNet: 0, dealerSelfNet: 12000, dealerHedgeNet: -15407 });
});

test('TPEx 融資融券', () => {
  const m = tpex.parseMargin(fx('tpex_margin_20261211.json'), D);
  assert.deepEqual(m.get('8155'), { marginPrevBal: 2577, marginBal: 2383, shortPrevBal: 112, shortBal: 109 });
});

test('TPEx：資料表為空視為無資料（休市）', () => {
  const empty = { stat: 'ok', date: '20261213', tables: [{ fields: [], data: [] }] };
  assert.throws(() => tpex.parseQuotes(empty, '2026-12-13'), { name: 'NoDataError' });
});

test('當沖統計：證交所與櫃買個股表（可當沖名單、暫停先賣後買）', () => {
  const a = twse.parseDayTrade(fx('twse_TWTB4U_20261211.json'), D);
  assert.deepEqual(a['2344'], { dayTradeShares: 33138000, suspendShortFirst: false });
  assert.deepEqual(a['2330'], { dayTradeShares: 9228000, suspendShortFirst: true });
  assert.equal(a['6213'], undefined); // 處置中，不在名單
  const b = tpex.parseDayTrade(fx('tpex_intraday_stat_20261211.json'), D);
  assert.deepEqual(b['3105'], { dayTradeShares: 4890000, suspendShortFirst: false });
  assert.throws(() => tpex.parseDayTrade(fx('tpex_intraday_stat_20261211.json'), '2026-12-10'), { name: 'NoDataError' });
});

test('注意股：證交所與櫃買', () => {
  const a = twse.parseNotice(fx('twse_notice_20261211.json'));
  assert.ok(a.includes('2355'));
  const b = tpex.parseAttention(fx('tpex_attention_20261211.json'));
  assert.ok(b.includes('1591'));
});
