// src/config.js
//
// 集中放置跨站連結等設定值，方便日後修改，不用到處找散落在各元件裡的網址字串。

// stock_view（另一個股市觀測站，haubar/stock_view）的網址。
export const STOCK_VIEW_BASE_URL = 'https://stock-vvv.netlify.app';

/**
 * 組出連到 stock_view、顯示某檔股票歷史資料的網址。
 * stock_view 那邊會讀取 `code` 這個查詢參數，自動帶入搜尋框並觸發查詢
 * （見 stock_view 的 src/App.vue：applyQueryParamStock()）。
 *
 * 從隔日沖連過去時可帶訊號（stock_view 的 src/utils/nextday.js 解析）：K 線圖會標出訊號日與 T+1、
 * 畫進場區間與停損線。nd＝訊號日、side＝long／short、lo／hi＝T+1 開盤進場區間（價格）、stop＝停損 %。
 * @param {string} code 股票代碼
 * @param {{ date?: string, side?: string, lo?: number|null, hi?: number|null, stopPct?: number|null }} [nextday]
 * @returns {string}
 */
export const buildStockViewUrl = (code, nextday) => {
  const q = new URLSearchParams({ code: String(code) });
  if (nextday?.date && (nextday.side === 'long' || nextday.side === 'short')) {
    q.set('nd', nextday.date);
    q.set('side', nextday.side);
    for (const [k, v] of [['lo', nextday.lo], ['hi', nextday.hi], ['stop', nextday.stopPct]]) {
      if (typeof v === 'number' && Number.isFinite(v)) q.set(k, String(v));
    }
  }
  return `${STOCK_VIEW_BASE_URL}/?${q}`;
};

/**
 * 個股籌碼頁（MoneyDJ 提供給券商的同款頁面）。2026-12-30 富邦那套整站停了（HTTP 410），
 * 改連永豐金的同款頁。舊訊號檔裡存的 fubonUrl 還是富邦網址，所以畫面一律用這裡組，不讀 fubonUrl。
 */
export const stockChipUrl = (code) => `https://stockchannelnew.sinotrade.com.tw/z/zc/zco/zco_${encodeURIComponent(String(code))}.djhtm`;

/**
 * 三個站（原站首頁、隔日沖、驗證中心）與 stock_view K 線圖的共用導覽。
 * 每一頁頁首的 SiteNav 都用這份清單，順序就是畫面上的順序。
 * external：連到別的站（stock_view），同分頁開啟，對方頁首也有連回來的導覽。
 */
export const SITE_LINKS = [
  { id: 'home', label: '首頁', href: '/' },
  { id: 'nextday', label: '隔日沖', href: '/nextday.html' },
  { id: 'validation', label: '驗證中心', href: '/validation.html' },
  { id: 'chart', label: 'K 線圖表', href: `${STOCK_VIEW_BASE_URL}/`, external: true },
];
