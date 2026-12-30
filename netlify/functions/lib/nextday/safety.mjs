// netlify/functions/lib/nextday/safety.mjs
//
// 23:30／23:45 保險排程（2026-12-16 克拉克要求）：只在前面的排程有失敗時才補，
// 前面都完成就什麼都不做（不抓資料、不寫 Blobs）。
// 起因：2026-12-15 22:30 上櫃融資融券逾時，之後沒有排程，3 檔訊號留在「資料不足」。

import { keys } from './store.mjs';

/** 收集需不需要補：回傳原因字串；不需要回 null。 */
export function collectGap(status) {
  if (!status) return '當天還沒有收集紀錄';
  if (status.tradingDay === false) return null;
  if (status.complete) return null;
  return `缺 ${(status.missing || []).join('、') || '部分來源'}`;
}

/**
 * 計分需不需要補：回傳原因字串；不需要回 null。
 * entry：索引裡這一天的收集結果。計分當時缺的來源後來補齊了，也要補算
 * （2026-12-30 富邦整站 410：18:45 計分缺分點、0 檔，23:30 從備用站補齊，但 23:45 判斷不用補，清單一直是空的）。
 */
export function scoreGap(day, entry) {
  if (!day) return '當天還沒有訊號';
  if ((day.market?.flags || []).includes('資料不足')) return '大盤資料不足';
  const stillMissing = new Set(entry?.missing || []);
  const filled = (day.dataQuality?.missingSources || []).filter((id) => !stillMissing.has(id));
  if (filled.length) return `計分後補齊 ${filled.join('、')}`;
  const n = (day.signals || []).filter((s) => (s.flags || []).includes('資料不足')).length;
  return n ? `${n} 檔訊號資料不足` : null;
}

/** 讀當天收集狀態，判斷要不要補收集。 */
export async function checkCollect(store, date) {
  const status = await store.get(keys.status(date), { type: 'json' });
  return collectGap(status);
}

/** 讀當天訊號與索引，判斷要不要補計分。非交易日回 null。 */
export async function checkScore(store, date) {
  const index = await store.get(keys.index, { type: 'json' });
  if (index?.dates?.[date]?.tradingDay !== true) return null;
  return scoreGap(await store.get(keys.signals(date), { type: 'json' }), index.dates[date]);
}
