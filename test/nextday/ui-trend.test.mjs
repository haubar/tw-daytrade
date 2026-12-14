// M4 趨勢參考標籤的 UI 輔助函式與範例資料（SIGNAL_SCHEMA「M4」段）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TREND_DISCLAIMER, TREND_TERMS, fmtTrendCell, sortTrendTags, trendHorizons, trendRowTitle, trendRows, trendRuleLines,
  trendTagLabel, trendTagTitle, trendTermText,
} from '../../src/nextday/lib/trend.js';
import { GLOSSARY } from '../../src/nextday/lib/glossary.js';
import { GROUP_TABS } from '../../src/nextday/lib/outcome.js';
import { MOCK_CONFIG, MOCK_DAYS } from '../../src/nextday/mock/index.js';
import { MOCK_REPORT } from '../../src/nextday/mock/outcomes.js';

const S3 = { id: 'S3', name: '投信認養', direction: 'bullish', horizon: '5–20 日', reasons: ['投信連買 3 日'], flags: ['外資同買'] };

test('標籤文字：偏多寫期間與「偏多參考」，轉弱寫「轉弱」', () => {
  assert.equal(trendTagLabel(S3), '短中期偏多參考：投信認養');
  assert.equal(trendTagLabel({ ...S3, id: 'S5a', name: '軋空', horizon: '3–10 日' }), '短期偏多參考：軋空');
  assert.equal(trendTagLabel({ ...S3, direction: 'weakening' }), '轉弱：投信認養');
  assert.equal(trendTagLabel(null), '');
});

test('滑鼠說明含原因、附註、期間與「只供參考」', () => {
  const t = trendTagTitle(S3);
  for (const s of ['投信連買 3 日', '附註：外資同買', '參考期間：5–20 日', TREND_DISCLAIMER]) assert.ok(t.includes(s), s);
  assert.equal(TREND_DISCLAIMER, '只供參考，不是當沖訊號');
});

test('排序：S3→S5b，偏多在轉弱前', () => {
  const tags = [
    { id: 'S5b', direction: 'bullish' }, { id: 'S3', direction: 'weakening' }, { id: 'S3', direction: 'bullish' }, { id: 'S4', direction: 'bullish' },
  ];
  assert.deepEqual(sortTrendTags(tags).map((t) => `${t.id}:${t.direction}`), ['S3:bullish', 'S3:weakening', 'S4:bullish', 'S5b:bullish']);
  assert.deepEqual(sortTrendTags(undefined), []);
});

test('報表格：n=0 顯示「尚未到期」，否則平均／中位數／n', () => {
  assert.deepEqual(fmtTrendCell({ n: 0, avg: null, median: null }), { pending: true, text: '尚未到期' });
  assert.deepEqual(fmtTrendCell(undefined), { pending: true, text: '尚未到期' });
  assert.deepEqual(fmtTrendCell({ n: 10, avg: 1.2, median: -0.8 }), { pending: false, avg: '+1.20%', median: '-0.80%', n: 10 });
  assert.deepEqual(trendHorizons({ key: 'x', r20: {}, r5: {}, r10: {}, count: 1 }), [5, 10, 20]);
  assert.equal(trendRowTitle({ name: '軋空', direction: 'bullish' }), '偏多參考：軋空');
  assert.equal(trendRowTitle({ name: '軋空', direction: 'weakening' }), '轉弱：軋空');
});

test('報表有「趨勢參考」分頁，範例的 report.trend 偏多與轉弱分開', () => {
  assert.ok(GROUP_TABS.some((g) => g.id === 'trend' && g.label === '趨勢參考'));
  const rows = trendRows(MOCK_REPORT);
  assert.deepEqual(rows.map((r) => r.key), ['S3:bullish', 'S3:weakening', 'S4:bullish', 'S5a:bullish']);
  for (const r of rows) {
    assert.deepEqual(trendHorizons(r), [5, 10, 20]);
    for (const h of [5, 10, 20]) {
      const c = r[`r${h}`];
      assert.ok(c.n <= r.count);
      if (c.n === 0) assert.equal(c.avg, null);
    }
  }
  assert.ok(rows.some((r) => r.r20.n === 0), '至少一格尚未到期');
  assert.deepEqual(trendRows({}), []);
});

test('名詞解釋有 6 個趨勢詞，標籤名稱都查得到', () => {
  for (const t of TREND_TERMS) assert.ok(GLOSSARY.some((g) => g.term === t), t);
  for (const name of ['投信認養', '籌碼集中', '軋空', '籌碼沉澱']) assert.ok(trendTermText({ name }), name);
  assert.equal(trendTermText({ name: '不存在' }), null);
});

test('參數頁：config.trend 寫成四條白話規則', () => {
  const cfg = JSON.parse(readFileSync(new URL('../../config/nextday.json', import.meta.url)));
  const lines = trendRuleLines(cfg.trend);
  assert.deepEqual(lines.map((l) => l.name), ['投信認養', '籌碼集中', '軋空', '籌碼沉澱']);
  assert.match(lines[0].text, /投信連 3 日買超、合計 ≥ 成交量 5%/);
  assert.ok(lines.every((l) => !l.text.includes('undefined')));
  assert.match(lines[3].text, /轉弱：收盤跌破標籤日前 10 日的最低點。$/);
  assert.match(trendRuleLines({ s5b: { ...cfg.trend.s5b, noNewLowDays: 7 } })[0].text, /標籤日前 7 日的最低點/);
  assert.deepEqual(trendRuleLines(null), []);
  // 範例設定與真實設定一致
  const { _note, ...real } = cfg.trend;
  assert.deepEqual(MOCK_CONFIG.trend, real);
});

test('範例訊號的 trendTags 符合 SIGNAL_SCHEMA', () => {
  const tags = Object.values(MOCK_DAYS).flatMap((d) => d.signals.flatMap((s) => s.trendTags));
  assert.ok(tags.some((t) => t.direction === 'bullish'));
  assert.ok(tags.some((t) => t.direction === 'weakening'));
  for (const t of tags) {
    assert.deepEqual(Object.keys(t).sort(), ['direction', 'flags', 'horizon', 'id', 'name', 'reasons']);
    assert.ok(['S3', 'S4', 'S5a', 'S5b'].includes(t.id));
    assert.ok(['bullish', 'weakening'].includes(t.direction));
    assert.ok(Array.isArray(t.reasons) && t.reasons.length);
  }
  for (const d of Object.values(MOCK_DAYS)) for (const s of d.signals) assert.ok(Array.isArray(s.trendTags), s.code);
});
