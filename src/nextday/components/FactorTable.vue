<template>
  <section>
    <h4 class="mb-2 flex flex-wrap items-baseline gap-x-2 text-base font-bold">
      {{ title }} <span class="font-mono">{{ fmtScore(total) }}</span>
      <span v-if="missingCount" class="text-xs font-normal text-gold">缺 {{ missingCount }} 項，依有資料的滿分換算</span>
    </h4>
    <!-- 電腦：三欄；手機：數值欄收起，改寫在因子名稱下方，不必左右滑 -->
    <DataTable :value="factors ?? []" data-key="key" :row-class="rowClass" class="text-sm" :aria-label="title">
      <Column header="因子">
        <template #body="{ data: f }">
          {{ f.label }}
          <span v-if="f.note" class="block text-xs text-mute">註：{{ f.note }}</span>
          <span class="block font-mono text-xs text-mute sm:hidden">數值 {{ valueText(f) }}</span>
        </template>
      </Column>
      <Column header="數值" header-class="hidden sm:table-cell" body-class="hidden text-right font-mono sm:table-cell" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
        <template #body="{ data: f }">{{ valueText(f) }}</template>
      </Column>
      <Column header="得分／滿分" header-class="whitespace-nowrap" body-class="text-right font-mono whitespace-nowrap" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
        <template #body="{ data: f }">{{ fmtFactorScore(f) }}</template>
      </Column>
    </DataTable>
  </section>
</template>

<script setup>
import { computed } from 'vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { MISSING, fmtFactorScore, fmtScore } from '../lib/format.js';

const props = defineProps({ title: String, total: Number, factors: Array });
const missingCount = computed(() => (props.factors ?? []).filter((f) => f.missing).length);
const valueText = (f) => (f.missing ? '缺' : f.display ?? MISSING);
const rowClass = (f) => (f.missing ? 'bg-gold/10 text-gold' : '');
</script>
