// src/nextday/lib/branches.js
// 清單和分點的關係：卡片上的「分點：…」一行，以及觀察分點頁的每日大買、大賣。

import { fmtAmtK, fmtInt } from './format.js';
import { TABS, tabOf } from './sort.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** 淨買賣的顯示：有金額寫金額（萬／億），只有張數寫「N 張」；都沒有回 null。不帶正負號。 */
export function netLabel(row) {
  if (isNum(row?.netAmtK)) return fmtAmtK(Math.abs(row.netAmtK));
  if (isNum(row?.netLots)) return `${fmtInt(Math.abs(row.netLots))} 張`;
  return null;
}

/** 淨方向：正為買、負為賣；沒有數字或為 0 回 0。金額優先，沒有金額才看張數。 */
export function netSign(row) {
  const v = isNum(row?.netAmtK) ? row.netAmtK : isNum(row?.netLots) ? row.netLots : null;
  return v === null || v === 0 ? 0 : Math.sign(v);
}

/**
 * 依淨買賣大小排序（絕對值由大到小）。金額和張數不能直接比，
 * 所以有金額的排前面（依金額），只有張數的排後面（依張數）。
 */
export function compareNet(a, b) {
  const aAmt = isNum(a.netAmtK), bAmt = isNum(b.netAmtK);
  if (aAmt !== bAmt) return aAmt ? -1 : 1;
  if (aAmt) return Math.abs(b.netAmtK) - Math.abs(a.netAmtK);
  return Math.abs(b.netLots ?? 0) - Math.abs(a.netLots ?? 0);
}

/**
 * 卡片上的分點摘要：signal.branches 依淨買金額排，最多 limit 個，超過寫「等 N 家」。
 * 放空（S2）訊號才列賣超的分點（寫「賣」），其他只列買超。
 * @returns {{ items: {name:string, verb:'買'|'賣', amount:string}[], more: number, text: string }}
 */
export function branchSummary(signal, limit = 3) {
  const allowSell = signal?.strategy === 'S2';
  const rows = (signal?.branches ?? [])
    .filter((b) => netLabel(b) !== null)
    .filter((b) => netSign(b) > 0 || (allowSell && netSign(b) < 0))
    .sort(compareNet);
  const items = rows.slice(0, limit).map((b) => ({ name: b.branchName, verb: netSign(b) > 0 ? '買' : '賣', amount: netLabel(b) }));
  const more = Math.max(0, rows.length - limit);
  const text = items.length
    ? `分點：${items.map((i) => `${i.name} ${i.verb} ${i.amount}`).join(' · ')}${more ? ` 等 ${more} 家` : ''}`
    : '';
  return { items, more, text };
}

/** 當天訊號的代號索引：code → { strategy, tab, label }（Tag 文字用分頁名稱）。 */
export function signalIndex(signals) {
  const tabLabel = Object.fromEntries(TABS.map((t) => [t.id, t.label]));
  return new Map((signals ?? []).map((s) => [s.code, { strategy: s.strategy, tab: tabOf(s), label: tabLabel[tabOf(s)] }]));
}

/**
 * 只留上市櫃普通股：四位數、非 0 開頭，排除存託憑證（91xx）。ETF（0050、00981A）、權證（六位數）都不列。
 * 規則同後端回吐率樣本（gapfill.mjs isCommon，另排除 91xx）。
 */
export const isCommonStock = (code) => /^[1-9]\d{3}$/.test(String(code ?? '')) && !String(code).startsWith('91');

/**
 * 觀察分點頁：把 branchDaily 的 rows 依分點分組（只留普通股），每個分點的大買、大賣各取前 top 名。
 * 分點順序照 branchstats（設定檔順序）；stats 沒列到的分點排在後面。
 * @returns {{ branchId, name, rate, samples, flags, buys: row[], sells: row[] }[]}
 */
export function branchDayCards(rows, stats, top = 10) {
  const byId = new Map();
  for (const r of rows ?? []) {
    if (!isCommonStock(r.code)) continue;
    if (!byId.has(r.branchId)) byId.set(r.branchId, { name: r.branchName, rows: [] });
    byId.get(r.branchId).rows.push(r);
  }
  const order = (stats ?? []).map((s) => s.branchId);
  const ids = [...new Set([...order.filter((id) => byId.has(id)), ...byId.keys()])];
  return ids.map((id) => {
    const st = (stats ?? []).find((s) => s.branchId === id);
    const list = byId.get(id).rows.filter((r) => netLabel(r) !== null);
    return {
      branchId: id,
      name: st?.name ?? byId.get(id).name,
      rate: st?.rate ?? null,
      samples: st?.samples ?? null,
      flags: st?.flags ?? [],
      buys: list.filter((r) => netSign(r) > 0).sort(compareNet).slice(0, top),
      sells: list.filter((r) => netSign(r) < 0).sort(compareNet).slice(0, top),
    };
  });
}

/** 卡片的 DOM id，讓觀察分點頁的 Tag 可以捲到那張卡片。 */
export const cardId = (code) => `nd-card-${code}`;
