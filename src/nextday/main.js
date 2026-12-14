import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import Tooltip from 'primevue/tooltip';
import App from './App.vue';
import { PRIMEVUE_OPTIONS } from './theme.js';
import '../styles/base.css';
import './nextday.css';
// 圖示字型（primeicons 7.0.0，MIT）只在隔日沖頁載入
import 'primeicons/primeicons.css';

// PrimeVue 只在隔日沖頁註冊（主站 src/main.js 不載入）
createApp(App).use(PrimeVue, PRIMEVUE_OPTIONS).directive('tooltip', Tooltip).mount('#app');
