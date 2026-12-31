// src/utils/_test-config.js
// 執行方式：node src/utils/_test-config.js

import { buildStockViewUrl, SITE_LINKS, STOCK_VIEW_BASE_URL } from '../../src/config.js';

let passed = 0;
let failed = 0;

function assertEqual(actual, expected, label) {
  const ok = actual === expected;
  if (ok) {
    passed++;
    console.log(`✅ ${label}`);
  } else {
    failed++;
    console.log(`❌ ${label}`);
    console.log('   期望:', JSON.stringify(expected));
    console.log('   實際:', JSON.stringify(actual));
  }
}

assertEqual(
  buildStockViewUrl('2330'),
  `${STOCK_VIEW_BASE_URL}/?code=2330`,
  '一般股票代碼應該正確組成網址'
);
assertEqual(
  buildStockViewUrl('8112A'),
  `${STOCK_VIEW_BASE_URL}/?code=8112A`,
  '含英文字母的特別股代碼（例如甲特股）應該正確組成網址'
);
assertEqual(
  buildStockViewUrl('A&B'),
  `${STOCK_VIEW_BASE_URL}/?code=A%26B`,
  '代碼含有網址特殊字元時應該正確編碼（防呆，理論上股票代碼不會有這種字元，但函式本身要正確）'
);

assertEqual(
  buildStockViewUrl('2451', { date: '2026-12-16', side: 'long', lo: 238.5, hi: 247.5, stopPct: 3 }),
  `${STOCK_VIEW_BASE_URL}/?code=2451&nd=2026-12-16&side=long&lo=238.5&hi=247.5&stop=3`,
  '隔日沖卡片連過去時帶訊號日、方向、進場區間、停損 %'
);
assertEqual(
  buildStockViewUrl('2451', { date: '2026-12-16', side: 'short', lo: null, hi: undefined }),
  `${STOCK_VIEW_BASE_URL}/?code=2451&nd=2026-12-16&side=short`,
  '缺的價格不帶'
);
assertEqual(
  buildStockViewUrl('2451', { date: '2026-12-16', side: undefined, lo: 1 }),
  `${STOCK_VIEW_BASE_URL}/?code=2451`,
  '沒有方向（不建議操作的股票）只帶代號'
);

assertEqual(SITE_LINKS.map((l) => l.id).join(','), 'home,nextday,validation,surge,chart', '站群導覽五個連結、順序固定');
assertEqual(SITE_LINKS.find((l) => l.id === 'surge').href, '/surge.html', '飆股連到 /surge.html');
assertEqual(SITE_LINKS.find((l) => l.id === 'chart').href, `${STOCK_VIEW_BASE_URL}/`, 'K 線圖表連到 stock_view');
assertEqual(SITE_LINKS.filter((l) => l.external).length, 1, '只有 K 線圖表是外站');

console.log(`\n測試結果：${passed} 通過, ${failed} 失敗`);
process.exit(failed > 0 ? 1 : 0);
