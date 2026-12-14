<template>
  <Card v-if="items?.length" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
      <h3 class="font-bold">最近的結果</h3>
      <p class="text-xs text-mute">每一筆訊號隔天實際怎麼走。<span class="sm:hidden">表格可以左右滑動 →</span></p>
      <DataTable :value="shown" :data-key="rowKey" scrollable table-style="min-width: 34rem" class="mt-2 text-sm">
        <Column field="date" header="訊號日" body-class="font-mono text-xs text-mute whitespace-nowrap" />
        <Column header="股票" body-class="whitespace-nowrap">
          <template #body="{ data: o }"><span class="font-mono">{{ o.code }}</span> {{ o.name }}</template>
        </Column>
        <Column header="策略" body-class="whitespace-nowrap">
          <template #body="{ data: o }">
            <span class="text-xs text-mute">{{ groupKeyLabel('strategy', o.strategy) }} · 風險{{ riskLabel(o.riskLevel) }}</span>
            <span v-if="o.historical" class="block text-xs text-crest">歷史重建</span>
          </template>
        </Column>
        <Column header="隔天" body-class="text-right whitespace-nowrap" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
          <template #body="{ data: o }"><OutcomeBadge :outcome="o" /></template>
        </Column>
      </DataTable>
      <Button
        v-if="sorted.length > LIMIT"
        link
        size="small"
        class="mt-2 px-0"
        :label="all ? '只看最近 ' + LIMIT + ' 筆' : `顯示全部 ${sorted.length} 筆`"
        @click="all = !all"
      />
    </template>
  </Card>
</template>

<script setup>
import { computed, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import OutcomeBadge from './OutcomeBadge.vue';
import { riskLabel } from '../lib/format.js';
import { groupKeyLabel } from '../lib/outcome.js';

const props = defineProps({ items: Array });
const LIMIT = 10;
const all = ref(false);
const rowKey = (o) => `${o.date}-${o.code}-${o.strategy}`;
// 新到舊；同日依代號
const sorted = computed(() =>
  [...(props.items ?? [])].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.code).localeCompare(String(b.code))),
);
const shown = computed(() => (all.value ? sorted.value : sorted.value.slice(0, LIMIT)));
</script>
