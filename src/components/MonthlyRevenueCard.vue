<script setup>
// MonthlyRevenueCard.vue — 自選股「查看資料」的月營收（2026-12-17 從 sss 收進來）。
// 資料來自 stock-detail 的 monthlyRevenue（證交所／櫃買中心官方 openapi）。
// 讀不到時顯示「狀態未知」與原因，不顯示 0。
import { computed } from 'vue';
import Term from './base/Term.vue';
import { changeClass, fmtRevenueK, fmtSignedPct, revenueMeaning } from '../utils/watchlistAnalysis.js';

const props = defineProps({
  revenue: { type: Object, default: null },
  loading: { type: Boolean, default: false },
});

const ok = computed(() => props.revenue?.status === 'ok');
const periodText = computed(() => {
  const p = props.revenue?.period;
  if (!p) return '';
  const [y, m] = p.split('-');
  return `${y} 年 ${Number(m)} 月`;
});
</script>

<template>
  <section class="mt-3 rounded-lg border border-hairline bg-ink/40 p-3 sm:p-4" aria-label="月營收">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h4 class="m-0 text-[0.95rem] font-bold text-paper">最近<Term term="月營收" /><template v-if="ok">（{{ periodText }}）</template></h4>
      <span v-if="ok && revenue.publishedOn" class="text-[0.7rem] text-mute">官方 {{ revenue.publishedOn }} 出表</span>
    </div>

    <p v-if="loading" class="m-0 mt-2 text-sm text-mute">正在讀取月營收…</p>
    <template v-else-if="ok">
      <dl class="m-0 mt-2 grid grid-cols-3 gap-2 text-sm">
        <div><dt class="text-xs text-mute">當月營收</dt><dd class="m-0 whitespace-nowrap font-mono text-sm font-bold text-paper sm:text-base">{{ fmtRevenueK(revenue.revenueK) }}</dd></div>
        <div><dt class="text-xs text-mute"><Term term="月增率" /></dt><dd class="m-0 font-mono text-base font-bold" :class="changeClass(revenue.momPct)">{{ fmtSignedPct(revenue.momPct) }}</dd></div>
        <div><dt class="text-xs text-mute"><Term term="年增率" /></dt><dd class="m-0 font-mono text-base font-bold" :class="changeClass(revenue.yoyPct)">{{ fmtSignedPct(revenue.yoyPct) }}</dd></div>
      </dl>
      <p class="m-0 mt-2 text-sm leading-relaxed text-paper/90">{{ revenueMeaning(revenue) }}</p>
      <p class="m-0 mt-1 text-[0.7rem] leading-relaxed text-mute">
        今年累計 {{ fmtRevenueK(revenue.ytdRevenueK) }}（比去年同期 {{ fmtSignedPct(revenue.ytdYoyPct) }}）· 月增率容易受工作天數、淡旺季影響，看年增率比較準。
        <template v-if="revenue.note">公司備註：{{ revenue.note.replace(/[。.]+$/, "") }}。</template>
        來源：{{ revenue.source }}
      </p>
    </template>
    <p v-else class="m-0 mt-2 rounded border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
      月營收狀態未知：{{ revenue?.reason || '這次沒有取得月營收。' }}
    </p>
  </section>
</template>
