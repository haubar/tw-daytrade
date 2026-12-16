// netlify/functions/lib/origin-guard.mjs
// 寫入與回補端點只接受「從本站頁面發出」或「自己在網址列打開」的請求（2026-12-16 克拉克決定先不加 token）。
//
// 擋得住：別的網站用瀏覽器偷打（CSRF）、別人隨手貼連結誘導點擊。
// 擋不住：curl／腳本自己偽造標頭。真的要防有心人，要改用 token（PLAN §8）。
//
// 判斷順序：
// 1. 有 Origin：必須和函式本身同一個網域（正式站、deploy preview 都自動符合），
//    或是正式網域；localhost 只在函式本身也跑在 localhost（netlify dev）時放行。
// 2. 沒有 Origin（瀏覽器同站 GET 通常不送）：看 Sec-Fetch-Site——
//    same-origin（本站頁面發出）或 none（使用者自己輸入網址、書籤）放行；cross-site／same-site 或沒有這個標頭（curl）擋掉。

import { jsonResponse } from './http.mjs';

export const ALLOWED_HOSTS = ['tw-daytrade.netlify.app'];
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

function hostOf(u) {
  try {
    return new URL(u);
  } catch {
    return null;
  }
}

/** 是不是從本站頁面（或使用者自己打開網址）發出的請求。 */
export function isSameSiteRequest(req) {
  const self = hostOf(req.url);
  const origin = req.headers.get('origin');
  if (origin) {
    const o = hostOf(origin);
    if (!o) return false;
    if (LOCAL.has(o.hostname)) return !!self && LOCAL.has(self.hostname);
    return (!!self && o.host === self.host) || ALLOWED_HOSTS.includes(o.host);
  }
  const site = req.headers.get('sec-fetch-site');
  return site === 'same-origin' || site === 'none';
}

/** 不是本站來源就回 403；是的話回 null，呼叫端繼續處理。 */
export function rejectCrossSite(req) {
  if (isSameSiteRequest(req)) return null;
  return jsonResponse({ error: '只接受從本站頁面發出的操作。' }, 403);
}
