import { createApp } from 'vue';
import App from './App.vue';
import './validation.css';

// 驗證中心：獨立頁面、獨立建置（vite --mode validation），不載入 PrimeVue 與 Tailwind，
// 不影響首頁與隔日沖頁的檔案大小。
createApp(App).mount('#app');
