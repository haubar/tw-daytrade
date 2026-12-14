// src/nextday/theme.js
// 隔日沖頁的 PrimeVue 主題：Aura 為底，primary 用原本的金色，深色 surface 用原本的墨黑色階。
// 只在 src/nextday/main.js 使用，不影響主站。

import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// 以 #d7a233（原 --color-gold）為 500 的金色色階
const gold = {
  50: '#fdf8ec', 100: '#f9eccb', 200: '#f2d896', 300: '#eac262', 400: '#e0b045', 500: '#d7a233',
  600: '#b98626', 700: '#966a20', 800: '#74521d', 900: '#5c4219', 950: '#33240c',
};

// 深色 surface：0 是內文色，400 是次要文字，700 框線，800 浮起底色，900 卡片，950 頁面底色
const ink = {
  0: '#edebe4', 50: '#e3e1da', 100: '#d4d5dc', 200: '#c4c7d3', 300: '#b6bacb', 400: '#a7acbf',
  500: '#7d8296', 600: '#555a6d', 700: '#2e3140', 800: '#23262f', 900: '#1b1d27', 950: '#12131a',
};

export const DARK_CLASS = 'nd-dark';

export const NextdayPreset = definePreset(Aura, {
  // 表格儲存格內距縮小一點，手機上比較不會擠成直排
  components: {
    datatable: {
      headerCell: { padding: '0.625rem 0.625rem' },
      bodyCell: { padding: '0.625rem 0.625rem' },
    },
  },
  semantic: {
    primary: gold,
    colorScheme: {
      dark: {
        surface: ink,
        primary: { color: '{primary.500}', contrastColor: '{surface.950}', hoverColor: '{primary.400}', activeColor: '{primary.300}' },
      },
    },
  },
});

export const PRIMEVUE_OPTIONS = {
  theme: {
    preset: NextdayPreset,
    options: {
      darkModeSelector: `.${DARK_CLASS}`,
      // 放進 primevue 這一層；層的順序寫在 nextday.html，讓 Tailwind 的 utilities 可以蓋過元件預設
      cssLayer: { name: 'primevue', order: 'theme, base, primevue, components, utilities' },
    },
  },
};
