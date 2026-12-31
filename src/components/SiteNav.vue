<script setup>
// 三個站（首頁、隔日沖、驗證中心）＋ stock_view K 線圖的共用頁首導覽。
// 三頁的樣式系統各不相同（Tailwind／PrimeVue／純 CSS），所以這裡只用 inherit 的顏色與自帶的小樣式，
// 放進任何一頁都跟著該頁的文字顏色走。
import { SITE_LINKS } from '../config.js';

defineProps({
  /** 目前所在頁的 id（home／nextday／validation／surge），該項標亮、不當連結。 */
  current: { type: String, required: true },
});
</script>

<template>
  <nav class="site-nav" aria-label="台股工具">
    <template v-for="l in SITE_LINKS" :key="l.id">
      <span v-if="l.id === current" class="site-nav-item is-current" aria-current="page">{{ l.label }}</span>
      <a v-else class="site-nav-item" :href="l.href">{{ l.label }}<span v-if="l.external" class="site-nav-ext" aria-hidden="true">↗</span></a>
    </template>
  </nav>
</template>

<style scoped>
.site-nav { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; font-size: 0.875rem; line-height: 1.6; }
.site-nav-item { color: inherit; opacity: 0.72; text-decoration: none; padding: 2px 0; border-bottom: 2px solid transparent; }
a.site-nav-item:hover { opacity: 1; text-decoration: underline; }
.site-nav-item.is-current { opacity: 1; font-weight: 700; border-bottom-color: currentColor; }
.site-nav-ext { margin-left: 2px; font-size: 0.75em; }
</style>
