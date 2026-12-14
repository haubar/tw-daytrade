<template>
  <section v-if="items?.length" class="rounded-lg border border-hairline bg-panel p-4 sm:p-5">
    <h3 class="font-bold">最近的結果</h3>
    <p class="text-xs text-mute">每一筆訊號隔天實際怎麼走。</p>
    <ul class="mt-2 divide-y divide-hairline text-sm">
      <li v-for="o in shown" :key="`${o.date}-${o.code}-${o.strategy}`" class="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
        <span class="font-mono text-xs text-mute">{{ o.date }}</span>
        <span class="font-mono">{{ o.code }}</span>
        <span>{{ o.name }}</span>
        <span class="text-xs text-mute">{{ groupKeyLabel('strategy', o.strategy) }} · 風險{{ riskLabel(o.riskLevel) }}</span>
        <span v-if="o.historical" class="text-xs text-crest">歷史重建</span>
        <span class="ml-auto"><OutcomeBadge :outcome="o" /></span>
      </li>
    </ul>
    <button
      v-if="sorted.length > LIMIT"
      type="button"
      class="mt-2 text-sm text-gold underline"
      @click="all = !all"
    >
      {{ all ? '只看最近 ' + LIMIT + ' 筆' : `顯示全部 ${sorted.length} 筆` }}
    </button>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue';
import OutcomeBadge from './OutcomeBadge.vue';
import { riskLabel } from '../lib/format.js';
import { groupKeyLabel } from '../lib/outcome.js';

const props = defineProps({ items: Array });
const LIMIT = 10;
const all = ref(false);
// 新到舊；同日依代號
const sorted = computed(() =>
  [...(props.items ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.code).localeCompare(String(b.code))),
);
const shown = computed(() => (all.value ? sorted.value : sorted.value.slice(0, LIMIT)));
</script>
