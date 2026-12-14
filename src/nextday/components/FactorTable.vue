<template>
  <section>
    <h4 class="mb-2 flex flex-wrap items-baseline gap-x-2 text-base font-bold">
      {{ title }} <span class="font-mono">{{ fmtScore(total) }}</span>
      <span v-if="missingCount" class="text-xs font-normal text-gold">缺 {{ missingCount }} 項，依有資料的滿分換算</span>
    </h4>
    <!-- 電腦：三欄；手機：第一行「因子｜得分」，第二行「數值」，不必左右滑 -->
    <div class="text-sm" role="table" :aria-label="title">
      <div class="hidden gap-x-3 pb-1.5 text-xs text-mute sm:grid sm:grid-cols-[1fr_8rem_7rem]" role="row">
        <span role="columnheader">因子</span>
        <span class="text-right" role="columnheader">數值</span>
        <span class="text-right" role="columnheader">得分／滿分</span>
      </div>
      <div
        v-for="f in factors ?? []"
        :key="f.key"
        class="grid grid-cols-[1fr_auto] gap-x-3 border-t border-hairline px-1 py-2.5 sm:grid-cols-[1fr_8rem_7rem]"
        :class="f.missing ? 'bg-gold/10 text-gold' : ''"
        role="row"
      >
        <div role="cell">
          {{ f.label }}
          <span v-if="f.note" class="block text-xs text-mute">註：{{ f.note }}</span>
        </div>
        <div class="order-3 col-span-2 font-mono text-xs text-mute sm:order-none sm:col-span-1 sm:text-right sm:text-sm sm:text-paper" :class="f.missing ? 'sm:text-gold' : ''" role="cell">
          <span class="sm:hidden">數值 </span>{{ f.missing ? '缺' : f.display ?? MISSING }}
        </div>
        <div class="text-right font-mono" role="cell">{{ fmtFactorScore(f) }}</div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { MISSING, fmtFactorScore, fmtScore } from '../lib/format.js';

const props = defineProps({ title: String, total: Number, factors: Array });
const missingCount = computed(() => (props.factors ?? []).filter((f) => f.missing).length);
</script>
