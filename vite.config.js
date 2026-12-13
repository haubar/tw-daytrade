import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  build: {
    rollupOptions: {
      // 多頁：既有首頁 + 隔日沖獨立頁（/nextday）
      input: {
        main: resolve(root, 'index.html'),
        nextday: resolve(root, 'nextday.html'),
      },
    },
  },
  server: {
    proxy: {
      // 本機開發時，把對 Netlify Functions 的請求轉發到 `netlify dev` 開的埠（預設 8888）
      // 如果沒有跑 netlify dev，這個 proxy 會失敗，前端會自動改用內建的範例資料（見 src/sampleData.js）
      '/.netlify/functions': 'http://localhost:8888',
    },
  },
});
