import { createApp } from 'vue';
import App from './App.vue';
import './surge.css';

// 飆股賭場（波段）：獨立頁面、獨立建置（vite --mode surge），跟驗證中心一樣不載入 PrimeVue 與 Tailwind。
createApp(App).mount('#app');
