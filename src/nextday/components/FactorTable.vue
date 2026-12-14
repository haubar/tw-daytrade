<template>
  <section>
    <h4 class="mb-2 flex flex-wrap items-baseline gap-x-2 text-base font-bold">
      {{ title }} <span class="font-mono">{{ fmtScore(total) }}</span>
      <span v-if="missingCount" class="text-xs font-normal text-gold">缺 {{ missingCount }} 項，依有資料的滿分換算</span>
    </h4>
    <!-- 電腦：三欄；手機：數值欄收起，改寫在因子名稱下方，不必左右滑 -->
    <SimpleTable :columns="COLUMNS" :rows="factors ?? []" :row-key="(f) => f.key" :row-class="rowClass" :label="title" class="text-sm">
      <template #label="{ row: f }">
        {{ f.label }}
        <span v-if="f.note" class="block text-xs text-mute">註：{{ f.note }}</span>
        <span class="block font-mono text-xs text-mute sm:hidden">數值 {{ valueText(f) }}</span>
      </template>
      <template #value="{ row: f }">{{ valueText(f) }}</template>
      <template #score="{ row: f }">{{ fmtFactorScore(f) }}</template>
    </SimpleTable>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import SimpleTable from './SimpleTable.vue';
import { MISSING, fmtFactorScore, fmtScore } from '../lib/format.js';

const props = defineProps({ title: String, total: Number, factors: Array });
const COLUMNS = [
  { key: 'label', header: '因子' },
  { key: 'value', header: '數值', align: 'right', headerClass: 'hidden sm:table-cell', bodyClass: 'hidden font-mono sm:table-cell' },
  { key: 'score', header: '得分／滿分', align: 'right', headerClass: 'whitespace-nowrap', bodyClass: 'font-mono whitespace-nowrap' },
];
const missingCount = computed(() => (props.factors ?? []).filter((f) => f.missing).length);
const valueText = (f) => (f.missing ? '缺' : f.display ?? MISSING);
const rowClass = (f) => (f.missing ? 'bg-gold/10 text-gold' : '');
</script>
