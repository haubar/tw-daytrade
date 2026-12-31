import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';

// 兩個頁面分兩次建置（npm run build 會依序跑），彼此不共用 chunk：
// 隔日沖頁的 PrimeVue 等依賴不會讓既有首頁載入的檔案變大（PLAN §6 隔離規則）。
// - 預設：只建首頁，會清空 dist。
// - --mode nextday：只建 /nextday.html，不清空 dist。
// - --mode validation：只建 /validation.html（驗證中心），不清空 dist。
// - --mode surge：只建 /surge.html（飆股・波段），不清空 dist。
export default defineConfig(({ mode }) => ({
  plugins: [vue(), tailwindcss()],
  build: {
    emptyOutDir: !['nextday', 'validation', 'surge'].includes(mode),
    rollupOptions: {
      input:
        mode === 'nextday'
          ? { nextday: resolve(root, 'nextday.html') }
          : mode === 'validation'
            ? { validation: resolve(root, 'validation.html') }
            : mode === 'surge'
              ? { surge: resolve(root, 'surge.html') }
              : { main: resolve(root, 'index.html') },
    },
  },
  server: {
    proxy: {
      // 本機開發時，把對 Netlify Functions 的請求轉發到 `netlify dev` 開的埠（預設 8888）
      // 如果沒有跑 netlify dev，這個 proxy 會失敗，前端會自動改用內建的範例資料（見 src/sampleData.js）
      '/.netlify/functions': 'http://localhost:8888',
    },
  },
}));
