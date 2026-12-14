// src/nextday/lib/trend.js
// M4 趨勢參考標籤（SIGNAL_SCHEMA「M4」段）：只供參考，不是當沖訊號，不影響策略與部位。

import { fmtPct } from './format.js';
import { GLOSSARY } from './glossary.js';

export const TREND_ORDER = ['S3', 'S4', 'S5a', 'S5b'];
const DIRECTION_ORDER = ['bullish', 'weakening'];

// 參考期間 → 白話（5–20 日是短中期，3–10 日是短期）
const HORIZON_PLAIN = { '5–20 日': '短中期', '3–10 日': '短期' };

export const TREND_DISCLAIMER = '只供參考，不是當沖訊號';

/** 趨勢參考相關的名詞（名詞解釋面板用）。 */
export const TREND_TERMS = ['趨勢參考標籤', '投信認養', '籌碼集中', '軋空', '籌碼沉澱', '轉弱'];

/** 標籤名稱的一句白話條件（取自名詞解釋）。 */
export function trendTermText(tag) {
  return GLOSSARY.find((g) => g.term === tag?.name)?.text ?? null;
}

/** 標籤文字：偏多「短中期偏多參考：投信認養」、轉弱「轉弱：投信認養」。 */
export function trendTagLabel(tag) {
  if (!tag) return '';
  if (tag.direction === 'weakening') return `轉弱：${tag.name}`;
  const period = HORIZON_PLAIN[tag.horizon] ?? '';
  return `${period}偏多參考：${tag.name}`;
}

/** 滑鼠移上去的說明（原因、附註、參考期間）。 */
export function trendTagTitle(tag) {
  if (!tag) return '';
  const lines = [trendTagLabel(tag), ...(tag.reasons ?? []).map((r) => `・${r}`)];
  if (tag.flags?.length) lines.push(`附註：${tag.flags.join('、')}`);
  if (tag.horizon) lines.push(`參考期間：${tag.horizon}`);
  lines.push(`（${TREND_DISCLAIMER}）`);
  return lines.join('\n');
}

const rank = (list, v) => (list.includes(v) ? list.indexOf(v) : list.length);

/** 卡片上的標籤：依 S3→S5b、偏多在前。 */
export function sortTrendTags(tags) {
  return [...(tags ?? [])].sort(
    (a, b) => rank(TREND_ORDER, a.id) - rank(TREND_ORDER, b.id) || rank(DIRECTION_ORDER, a.direction) - rank(DIRECTION_ORDER, b.direction),
  );
}

/** report.trend 的列，依 S3→S5b、偏多在前。 */
export function trendRows(report) {
  return sortTrendTags(Array.isArray(report?.trend) ? report.trend : []);
}

/** 一列有哪些天期（r5、r10、r20…），依天數排序。 */
export function trendHorizons(row) {
  return Object.keys(row ?? {})
    .map((k) => /^r(\d+)$/.exec(k))
    .filter(Boolean)
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
}

/** 一格報酬：n 為 0 →「尚未到期」。 */
export function fmtTrendCell(cell) {
  if (!cell || !cell.n) return { pending: true, text: '尚未到期' };
  return { pending: false, avg: fmtPct(cell.avg), median: fmtPct(cell.median), n: cell.n };
}

export function trendRowTitle(row) {
  return row?.direction === 'weakening' ? `轉弱：${row.name}` : `偏多參考：${row?.name ?? ''}`;
}

/** 參數頁：把 config.trend 寫成白話條件。缺的欄位以「—」顯示。 */
export function trendRuleLines(trend) {
  if (!trend) return [];
  const v = (x) => (x === null || x === undefined ? '—' : x);
  const { s3, s4, s5a, s5b } = trend;
  const out = [];
  if (s3) {
    out.push({
      name: '投信認養',
      text: `投信連 ${v(s3.trustDays)} 日買超、合計 ≥ 成交量 ${v(s3.trustPctOfVolume)}%，收盤在 ${v(s3.maDays)} 日線上且均線比 ${v(s3.maRisingLookback)} 日前高。轉弱：投信連 ${v(s3.exitTrustSellDays)} 日賣超或跌破 ${v(s3.exitMaDays)} 日線。`,
    });
  }
  if (s4) {
    out.push({
      name: '籌碼集中',
      text: `5 日集中度 > ${v(s4.conc5MinPct)}%、20 日集中度 > ${v(s4.conc20MinPct)}%，且 ${v(s4.rangeDays)} 日高低差 ≤ ${v(s4.rangeMaxPct)}%（盤整）或近 ${v(s4.breakoutWithinDays)} 日突破前高。轉弱：5 日集中度轉負，或跌破標籤日前 ${v(s4.rangeDays)} 日最低。`,
    });
  }
  if (s5a) {
    out.push({
      name: '軋空',
      text: `券資比 ≥ ${v(s5a.shortMarginRatioPct)}% 且融券增加，最高價創 ${v(s5a.highDays)} 日新高。轉弱：券資比從高點降 ≥ ${v(s5a.exitRatioDropPts)} 個百分點，且爆量（≥ 均量 ${v(s5a.exitVolumeMultiple)} 倍）不漲。`,
    });
  }
  if (s5b) {
    out.push({
      name: '籌碼沉澱',
      text: `融資比 ${v(s5b.marginDays)} 日前減 ≥ ${v(s5b.marginDropPct)}%，最低價高於前 ${v(s5b.noNewLowDays)} 日最低，投信＋外資今天買超且前 ${v(s5b.instTurnDays)} 日合計 ≤ 0。轉弱：收盤跌破標籤日前 ${v(s5b.noNewLowDays)} 日的最低點。`,
    });
  }
  return out;
}
