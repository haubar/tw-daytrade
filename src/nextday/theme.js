// src/nextday/theme.js
// 隔日沖頁的 PrimeVue 主題：Aura 原生配色，跟隨系統深淺色。
// 只在 src/nextday/main.js 使用，不影響主站。

import { definePreset } from '@primeuix/themes';
// 不 import 整個 Aura（它帶全部約 90 個元件的 token），只組實際用到的元件，打包小很多
import AuraBase from '@primeuix/themes/aura/base';
import auraCss from '@primeuix/themes/aura/css';
import accordion from '@primeuix/themes/aura/accordion';
import button from '@primeuix/themes/aura/button';
import card from '@primeuix/themes/aura/card';
import checkbox from '@primeuix/themes/aura/checkbox';
import datepicker from '@primeuix/themes/aura/datepicker';
import inputtext from '@primeuix/themes/aura/inputtext';
import message from '@primeuix/themes/aura/message';
import selectbutton from '@primeuix/themes/aura/selectbutton';
import tabs from '@primeuix/themes/aura/tabs';
import tag from '@primeuix/themes/aura/tag';
import togglebutton from '@primeuix/themes/aura/togglebutton';
import tooltip from '@primeuix/themes/aura/tooltip';

// 新增 PrimeVue 元件時，要把它（和它內部用到的元件，例如 SelectButton 用 ToggleButton）加進這裡
const Aura = {
  ...AuraBase,
  components: { accordion, button, card, checkbox, datepicker, inputtext, message, selectbutton, tabs, tag, togglebutton, tooltip },
  css: auraCss,
};

// 2026-12-15 克拉克決定：跟隨系統深淺色，兩套都用 Aura 原生配色（surface 不覆寫）。
// primary 用藍色：Aura 預設的 emerald 是綠色，在台股語意裡綠色代表「跌」，容易混淆。
export const NextdayPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '{blue.50}', 100: '{blue.100}', 200: '{blue.200}', 300: '{blue.300}', 400: '{blue.400}', 500: '{blue.500}',
      600: '{blue.600}', 700: '{blue.700}', 800: '{blue.800}', 900: '{blue.900}', 950: '{blue.950}',
    },
  },
});

// 日曆（DatePicker）的中文文字；沒寫到的沿用 PrimeVue 預設
const LOCALE_ZH = {
  firstDayOfWeek: 0,
  dayNames: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  dayNamesShort: ['日', '一', '二', '三', '四', '五', '六'],
  dayNamesMin: ['日', '一', '二', '三', '四', '五', '六'],
  monthNames: ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'],
  monthNamesShort: ['1 月', '2 月', '3 月', '4 月', '5 月', '6 月', '7 月', '8 月', '9 月', '10 月', '11 月', '12 月'],
  today: '今天',
  clear: '清除',
  chooseYear: '選年份',
  chooseMonth: '選月份',
  chooseDate: '選日期',
  prevDecade: '前十年',
  nextDecade: '後十年',
  prevYear: '前一年',
  nextYear: '後一年',
  prevMonth: '上個月',
  nextMonth: '下個月',
  weekHeader: '週',
};

export const PRIMEVUE_OPTIONS = {
  locale: LOCALE_ZH,
  theme: {
    preset: NextdayPreset,
    options: {
      // 跟隨系統（prefers-color-scheme）
      darkModeSelector: 'system',
      // 放進 primevue 這一層；層的順序寫在 nextday.html，讓 Tailwind 的 utilities 可以蓋過元件預設
      cssLayer: { name: 'primevue', order: 'theme, base, primevue, components, utilities' },
    },
  },
};
