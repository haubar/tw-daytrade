// src/nextday/lib/branches.js
// 清單和分點的關係：卡片上的「分點：…」一行，以及觀察分點頁的每日大買、大賣。

import { fmtAmtK, fmtInt } from './format.js';
import { TABS, tabOf } from './sort.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * 淨買賣的顯示：同時寫張數和金額，例如「1,230 張／2.50 億」。不帶正負號。
 * 富邦的張數榜、金額榜名單不同，常只有其中一項；有 close 時用收盤價換算另一項並標「約」
 * （張數 ≈ 金額(仟元) ÷ 收盤價；金額(仟元) ≈ 張數 × 收盤價）。都沒有回 null。
 */
export function netLabel(row, close = row?.close) {
  const amt = isNum(row?.netAmtK) ? Math.abs(row.netAmtK) : null;
  const lots = isNum(row?.netLots) ? Math.abs(row.netLots) : null;
  if (amt === null && lots === null) return null;
  const px = isNum(close) && close > 0 ? close : null;
  const lotsText = lots !== null ? `${fmtInt(lots)} 張` : px ? `約 ${fmtInt(amt / px)} 張` : null;
  const amtText = amt !== null ? fmtAmtK(amt) : px ? `約 ${fmtAmtK(lots * px)}` : null;
  return [lotsText, amtText].filter(Boolean).join('／');
}

/** 淨方向：正為買、負為賣；沒有數字或為 0 回 0。金額優先，沒有金額才看張數。 */
export function netSign(row) {
  const v = isNum(row?.netAmtK) ? row.netAmtK : isNum(row?.netLots) ? row.netLots : null;
  return v === null || v === 0 ? 0 : Math.sign(v);
}

/** 金額（仟元，絕對值）：有金額用金額，只有張數且有收盤價時用「張數 × 收盤價」估；都沒有回 null。 */
export function amountOf(row, close = row?.close) {
  if (isNum(row?.netAmtK)) return Math.abs(row.netAmtK);
  if (isNum(row?.netLots) && isNum(close) && close > 0) return Math.abs(row.netLots) * close;
  return null;
}

/**
 * 依淨買賣大小排序（由大到小）。有收盤價時一律用金額（含換算）比；
 * 換算不了的（沒金額也沒收盤價）排後面，依張數。
 */
export function compareNet(a, b, close) {
  const aAmt = amountOf(a, close ?? a.close), bAmt = amountOf(b, close ?? b.close);
  if ((aAmt === null) !== (bAmt === null)) return aAmt === null ? 1 : -1;
  if (aAmt !== null) return bAmt - aAmt;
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
    .sort((a, b) => compareNet(a, b, signal.close));
  const items = rows.slice(0, limit).map((b) => ({ name: b.branchName, verb: netSign(b) > 0 ? '買' : '賣', amount: netLabel(b, signal.close) }));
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

/**
 * 個股分點整理（2026-12-25 克拉克要求，同日改成只看同方向）：
 * 同一檔股票有 ≥ minCount 家觀察分點「一起大買」或「一起大賣」（各分點大買／大賣前 top 名）。
 * 回傳兩組：buys（一起買）、sells（一起賣），各依家數多到少、再依同方向合計金額大到小。
 * 另一個方向有出現的分點記在 others（例如 3 家買、1 家賣）。
 * @param {ReturnType<typeof branchDayCards>} cards
 * @returns {{ buys: Item[], sells: Item[] }}
 *   Item = { code, name, close, changePct, side:'buy'|'sell', count, amountK: number|null, items: {name, amount}[], others: {name, amount}[] }
 */
export function sameSideStocks(cards, minCount = 3) {
  const byCode = new Map();
  for (const c of cards ?? []) {
    for (const [list, side] of [[c.buys, 'buy'], [c.sells, 'sell']]) {
      for (const r of list ?? []) {
        if (!byCode.has(r.code)) byCode.set(r.code, { code: r.code, name: r.name, close: r.close ?? null, changePct: r.changePct ?? null, buy: [], sell: [] });
        byCode.get(r.code)[side].push({ branch: c.name, row: r });
      }
    }
  }
  const pick = (s, side) => {
    const mine = s[side].sort((a, b) => compareNet(a.row, b.row, s.close));
    const amounts = mine.map((x) => amountOf(x.row, s.close));
    const fmt = (x) => ({ name: x.branch, amount: netLabel(x.row, s.close) });
    return {
      code: s.code, name: s.name, close: s.close, changePct: s.changePct, side,
      count: mine.length,
      amountK: amounts.every((a) => a !== null) ? amounts.reduce((t, a) => t + a, 0) : null,
      items: mine.map(fmt),
      others: s[side === 'buy' ? 'sell' : 'buy'].map(fmt),
    };
  };
  const order = (a, b) => b.count - a.count || (b.amountK ?? -1) - (a.amountK ?? -1);
  const all = [...byCode.values()];
  return {
    buys: all.filter((s) => s.buy.length >= minCount).map((s) => pick(s, 'buy')).sort(order),
    sells: all.filter((s) => s.sell.length >= minCount).map((s) => pick(s, 'sell')).sort(order),
  };
}
