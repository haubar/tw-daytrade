<script setup>
// 站內各頁（首頁、隔日沖、驗證中心、飆股賭場）＋ stock_view K 線圖的共用頁首導覽。
// 四頁的樣式系統各不相同（Tailwind／PrimeVue／純 CSS），所以這裡只用 currentColor 混色與自帶的小樣式，
// 放進任何一頁都跟著該頁的文字顏色走（淺色、深色背景都適用）。
import { SITE_LINKS } from '../config.js';

defineProps({
  /** 目前所在頁的 id（home／nextday／validation／surge），該項標亮、不當連結。 */
  current: { type: String, required: true },
});
</script>

<template>
  <nav class="site-nav" aria-label="台股工具">
    <ul class="site-nav-list">
      <li v-for="l in SITE_LINKS" :key="l.id" :class="{ 'is-ext': l.external }">
        <span v-if="l.id === current" class="site-nav-item is-current" aria-current="page">{{ l.label }}</span>
        <a v-else class="site-nav-item" :href="l.href">{{ l.label }}<span v-if="l.external" class="site-nav-ext" aria-hidden="true">↗</span></a>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.site-nav { overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
.site-nav::-webkit-scrollbar { display: none; }
.site-nav-list {
  display: inline-flex; align-items: center; gap: 2px; margin: 0; padding: 3px; list-style: none;
  border-radius: 999px; white-space: nowrap;
  background: color-mix(in srgb, currentColor 6%, transparent);
  border: 1px solid color-mix(in srgb, currentColor 14%, transparent);
  font-size: 0.875rem; line-height: 1.4;
}
.site-nav-list li { display: flex; }
/* 外部站（K 線圖表）前面加一條細分隔線，表示會離開這個站 */
.site-nav-list li.is-ext { margin-left: 4px; padding-left: 6px; border-left: 1px solid color-mix(in srgb, currentColor 18%, transparent); }
.site-nav-item {
  display: inline-flex; align-items: center; padding: 5px 13px; border-radius: 999px;
  color: inherit; text-decoration: none; opacity: 0.72;
  transition: background-color 0.15s, opacity 0.15s;
}
a.site-nav-item:hover { opacity: 1; background: color-mix(in srgb, currentColor 10%, transparent); }
a.site-nav-item:focus-visible { opacity: 1; outline: 2px solid currentColor; outline-offset: 1px; }
.site-nav-item.is-current {
  opacity: 1; font-weight: 700;
  background: color-mix(in srgb, currentColor 16%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, currentColor 22%, transparent);
}
.site-nav-ext { margin-left: 3px; font-size: 0.75em; opacity: 0.8; }
@media (max-width: 420px) {
  .site-nav-list { font-size: 0.84rem; }
  .site-nav-item { padding: 5px 9px; }
  .site-nav-list li.is-ext { margin-left: 2px; padding-left: 3px; }
}
</style>
