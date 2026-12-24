// src/nextday/lib/compare.js
//
// 我的交易：前一晚的預測 vs 隔天的預測，排成比較表（2026-12-25 克拉克要求：
// 一眼看出前一晚的預測狀況和隔天的預測，用來判斷這檔隔天能不能再做）。純函式。

import { entryPrices, fmtPrice, positionLabel, riskLabel } from './format.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const sgn = (v, d = 2) => (isNum(v) ? `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}` : '—');
const yuan = (v) => (isNum(v) ? `${sgn(Math.round(v), 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} 元` : '—');
const md = (d) => (d ? d.slice(5).replace('-', '/') : '—');
const SIDE = { S1: '做多', S2: '放空', NONE: '不操作' };

/** 隔天能不能做：tone = go（可以做）／stop（不建議）／unknown */
export function verdictOf(pred) {
  if (!pred?.available) return { tone: 'unknown', title: '隔天無法預測', detail: pred?.reason ?? '沒有資料' };
  const s = pred.signal;
  const tag = pred.computed ? '（不在清單上，自選試算）' : '（清單上的預測）';
  if (s.strategy === 'NONE') return { tone: 'stop', title: '隔天不建議做', detail: `判斷「${s.label}」，系統沒有方向${tag}` };
  if (s.position === 'none') return { tone: 'stop', title: '隔天不建議做', detail: `判斷「${s.label}」（${SIDE[s.strategy]}），但${pred.positionReason?.replace(/^因為/, '') || '部位建議不做'}${tag}` };
  const p = entryPrices(s);
  const range = p?.openLo != null ? `，開盤 ${fmtPrice(p.openLo)}～${fmtPrice(p.openHi)} 才進場` : '';
  return { tone: 'go', title: `隔天可以${SIDE[s.strategy]}・${positionLabel(s.position)}`, detail: `判斷「${s.label}」${range}，虧 ${p?.stopPct ?? '—'}% 停損${tag}` };
}

function branchText(sig) {
  const bs = (sig?.branches ?? []).filter((b) => (b.netLots ?? 0) > 0 || (b.netAmtK ?? 0) > 0);
  if (!bs.length) return '沒有買超';
  const lots = bs.reduce((a, b) => a + (b.netLots ?? 0), 0);
  return `${bs.length} 家買超${lots ? `，共約 ${Math.round(lots).toLocaleString('en-US')} 張` : ''}`;
}

function poolText(pred) {
  if (pred.onList) return '有上清單';
  if (pred.excluded) return `被排除：${pred.excluded}`;
  // 條件順序跟 poolCheck 一樣
  const SHORT = ['分點買超不夠', '成交量不夠', '漲幅不到 3%', '千金股', '在處置期間', '不能當沖'];
  const failed = (pred.pool?.checks ?? []).map((c, i) => ({ ...c, short: SHORT[i] ?? c.label })).filter((c) => c.pass === false);
  return failed.length ? `沒上：${failed.map((c) => `${c.short}（${c.detail.replace(/^觀察分點/, '')}）`).join('、')}` : '條件都符合';
}

function entryText(sig) {
  const p = entryPrices(sig);
  if (!p || p.openLo == null) return '—（不操作）';
  return `${fmtPrice(p.openLo)}～${fmtPrice(p.openHi)}`;
}

/** 分數變化的白話：承接力越高越好、倒貨壓力和風險越高越差（以做多來看）。 */
function deltaText(a, b, higherIsBetter) {
  if (!isNum(a) || !isNum(b)) return '';
  const d = b - a;
  if (Math.abs(d) < 5) return '差不多';
  return `${(d > 0) === higherIsBetter ? '變好' : '變差'} ${d > 0 ? '↑' : '↓'}${Math.abs(d).toFixed(1)}`;
}

/** 前一晚的預測在交易當天的結果。 */
function resultText(row) {
  const o = row.predictionOutcome;
  const n = row.next;
  const sig = row.prediction?.signal;
  if (!n || !isNum(n.open) || !isNum(n.close)) return '沒有行情';
  const o2c = (n.close / n.open - 1) * 100;
  const dir = sig?.strategy === 'S1' ? (o2c > 0 ? '方向對' : '方向錯') : sig?.strategy === 'S2' ? (o2c < 0 ? '方向對' : '方向錯') : '';
  const rule = !o ? '' : o.entered ? `照規則${o.stopped ? '會停損' : '收盤出'} ${sgn(o.netPct)}%` : `照規則不進場（${o.skipReason}）`;
  return [`開盤→收盤 ${sgn(o2c)}%`, dir, rule].filter(Boolean).join('，');
}

/**
 * @returns {{ verdict, cols: [前一晚標題, 隔天標題], rows: [{ label, prev, next, change }], notes: string[] }}
 */
export function buildCompare(row, { todayListReady = true, historyDays = 60 } = {}) {
  const a = row.prediction?.available ? row.prediction : null;
  const b = row.nextPrediction?.available ? row.nextPrediction : null;
  const sa = a?.signal;
  const sb = b?.signal;
  const cell = (pred, fn) => (pred ? fn(pred.signal, pred) : '—');
  const rows = [
    { label: '收盤', prev: cell(a, (s) => `${fmtPrice(s.close)}（${sgn(s.changePct)}%）`), next: cell(b, (s) => `${fmtPrice(s.close)}（${sgn(s.changePct)}%）`), change: '' },
    { label: '判斷', prev: cell(a, (s) => `${s.label}（${SIDE[s.strategy]}）`), next: cell(b, (s) => `${s.label}（${SIDE[s.strategy]}）`), change: sa && sb ? (sa.label === sb.label ? '不變' : '改變') : '' },
    { label: '建議部位', prev: cell(a, (s, p) => `${positionLabel(s.position)}${p.positionReason ? `（${p.positionReason.replace(/^因為/, '')}）` : ''}`), next: cell(b, (s, p) => `${positionLabel(s.position)}${p.positionReason ? `（${p.positionReason.replace(/^因為/, '')}）` : ''}`), change: '' },
    { label: '承接力', prev: cell(a, (s) => fmtScore(s.support)), next: cell(b, (s) => fmtScore(s.support)), change: deltaText(sa?.support, sb?.support, true) },
    { label: '倒貨壓力', prev: cell(a, (s) => fmtScore(s.pressure)), next: cell(b, (s) => fmtScore(s.pressure)), change: deltaText(sa?.pressure, sb?.pressure, false) },
    { label: '當沖風險', prev: cell(a, (s) => `${fmtScore(s.risk)}（${riskLabel(s.riskLevel)}）`), next: cell(b, (s) => `${fmtScore(s.risk)}（${riskLabel(s.riskLevel)}）`), change: deltaText(sa?.risk, sb?.risk, false) },
    { label: '隔日沖分點', prev: cell(a, branchText), next: cell(b, branchText), change: '' },
    { label: '候選池', prev: a ? poolText(a) : '—', next: b ? poolText(b) : '—', change: '' },
    { label: '開盤進場區間', prev: cell(a, entryText), next: cell(b, entryText), change: '' },
    { label: '結果', prev: a ? resultText(row) : '—', next: b ? `待 ${b.tradeDate} 收盤後驗證` : '—', change: '' },
  ];

  const notes = [];
  if (row.dayTrade) {
    const d = row.diff;
    notes.push(`你當天：買 ${row.buyCount} 筆均價 ${fmtPrice(row.buyAvg)}、賣均價 ${fmtPrice(row.sellAvg)}，估計 ${yuan(row.net)}${d?.addedBelowStop ? '；有在停損價以下加碼' : ''}。`);
  } else notes.push(`你當天只有${row.buyShares ? '買' : '賣'}、還有 ${row.openShares.toLocaleString('en-US')} 股沒平倉，不算損益。`);
  const bb = (sb?.branches ?? []).filter((x) => (x.netLots ?? 0) > 0 || (x.netAmtK ?? 0) > 0);
  if (bb.length) notes.push(`${b.date} 有隔日沖分點買超（${bb.map((x) => x.branchName).join('、')}），它們習慣隔天賣，隔天開盤後可能有賣壓。`);
  if (b?.computed && !todayListReady) notes.push(`${b.date} 的清單還沒算出來（18:45 以後才有），隔天的預測是先用收盤資料試算的。`);
  if (b?.computed || a?.computed) notes.push('自選試算沒有 5 日籌碼集中度，承接力可能偏低。');
  const h = row.history;
  if (h) notes.push(`過去 ${historyDays} 個訊號日這檔上清單 ${h.listed} 次${h.entered ? `，照規則進場 ${h.entered} 次、賺 ${h.wins} 次，平均 ${sgn(h.avgNetPct)}%${h.entered < 10 ? '（次數太少，只能參考）' : ''}` : ''}。`);
  return { verdict: verdictOf(b), cols: [a ? `前一晚 ${md(a.date)}→${md(a.tradeDate)}` : '前一晚', b ? `隔天 ${md(b.date)}→${md(b.tradeDate)}` : '隔天'], rows, notes };
}

function fmtScore(v) {
  return isNum(v) ? v.toFixed(1) : '—';
}
