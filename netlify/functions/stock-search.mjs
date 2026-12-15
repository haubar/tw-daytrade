import { searchQuotes } from './lib/stock-search.mjs';
import { errorResponse, jsonResponse } from './lib/http.mjs';
import { loadMarketQuotes } from './lib/market-quotes.mjs';

export { loadNextdayQuotes, mergeQuotes } from './lib/market-quotes.mjs';

export default async (req) => {
  const url = new URL(req.url);
  const query = String(url.searchParams.get('q') ?? '').trim();
  if (req.method !== 'GET') return jsonResponse({ error: '只支援 GET' }, 405);
  if (query.length < 1) return jsonResponse({ error: '請輸入股票名稱或代碼' }, 400);

  try {
    const { quotes, errors } = await loadMarketQuotes();

    return jsonResponse({
      query,
      items: searchQuotes(quotes, query),
      sourceErrors: errors,
    });
  } catch (error) {
    return errorResponse(error);
  }
};
