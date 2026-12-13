// netlify/functions/nextday-probe.mjs
//
// 隔日沖模組 M0 可行性探測端點（只在手動呼叫時抓取，無排程）。
// 用途：在 Netlify 環境確認富邦分點頁可抓、Big5 可解、股名與張數解得出來。
//
//   GET /.netlify/functions/nextday-probe                 → 凱基-台北 近一日
//   GET /.netlify/functions/nextday-probe?a=8440&b=8440&date=2026-12-01
//
// M1 正式收集上線後可刪除。

import { fetchBranchDaily } from './lib/nextday/sources/fubon.mjs';
import { jsonResponse } from './lib/http.mjs';

export default async (req) => {
  const url = new URL(req.url);
  const a = url.searchParams.get('a') || '9200';
  const b = url.searchParams.get('b') || '9268';
  const date = url.searchParams.get('date') || undefined;
  const unit = url.searchParams.get('unit') === 'B' ? 'B' : 'E';
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return jsonResponse({ ok: false, error: 'date 格式需為 YYYY-MM-DD' }, 400);
  }

  const startedAt = Date.now();
  try {
    const r = await fetchBranchDaily({ a, b, unit, date });
    return jsonResponse({
      ok: true,
      elapsedMs: Date.now() - startedAt,
      runtime: { node: process.version, big5: new TextDecoder('big5').decode(new Uint8Array([0xa5, 0x78])) === '台' },
      url: r.url,
      dataDate: r.dataDate,
      unit: r.unit,
      brokerId: r.brokerId,
      branchId: r.branchId,
      buyCount: r.buy.length,
      sellCount: r.sell.length,
      malformed: r.malformed,
      buySample: r.buy.slice(0, 5),
      sellSample: r.sell.slice(0, 5),
      namedStocks: r.buy.filter((x) => /^\d{4}$/.test(x.code)).slice(0, 5),
    });
  } catch (error) {
    return jsonResponse({ ok: false, elapsedMs: Date.now() - startedAt, error: String(error?.message || error) }, 502);
  }
};
