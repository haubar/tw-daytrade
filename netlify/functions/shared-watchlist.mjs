import { addToSharedWatchlist, getSharedWatchlist, removeFromSharedWatchlist } from './lib/watchlist.mjs';
import { verifyStock } from './lib/market-quotes.mjs';
import { jsonResponse } from './lib/http.mjs';
import { rejectCrossSite } from './lib/origin-guard.mjs';

export default async (req) => {
  try {
    if (req.method === 'GET') return jsonResponse(await getSharedWatchlist());
    if (req.method !== 'POST' && req.method !== 'DELETE') return jsonResponse({ error: '只支援 GET、POST、DELETE' }, 405);
    // 新增／刪除只接受本站頁面發出的請求（見 lib/origin-guard.mjs）
    const blocked = rejectCrossSite(req);
    if (blocked) return blocked;

    const body = await req.json();
    if (req.method === 'POST') {
      // 確認股票存在：先查隔日沖收集的行情，找不到再即時單獨查證交所／櫃買（2026-12-16）
      const { quote: verified, unavailable } = await verifyStock(body?.code);
      if (!verified) {
        return jsonResponse({ error: unavailable ? '目前無法取得上市／上櫃行情，暫時無法確認這檔股票，請稍後再試。' : '找不到這檔股票的有效行情，請重新搜尋後再加入。' }, unavailable ? 503 : 400);
      }
      return jsonResponse(await addToSharedWatchlist({
        ...body,
        code: verified.code,
        name: verified.name,
        market: verified.market,
      }));
    }

    const result = await removeFromSharedWatchlist(body?.code);
    return jsonResponse({ ...result.watchlist, removed: result.removed });
  } catch (error) {
    const message = error instanceof SyntaxError ? '請提供合法的 JSON' : error.message;
    return jsonResponse({ error: message || '自選股操作失敗' }, 400);
  }
};
