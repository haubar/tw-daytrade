<template>
  <section>
    <h4 class="mb-2 text-base font-bold">觀察分點</h4>
    <p v-if="!branches?.length" class="text-sm text-mute">沒有觀察分點資料。</p>
    <template v-else>
      <p class="mb-1 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
      <DataTable :value="branches" data-key="branchName" scrollable table-style="min-width: 30rem" class="text-sm">
        <Column field="branchName" header="分點" />
        <Column header="淨買（張）" body-class="text-right font-mono" :pt="RIGHT">
          <template #body="{ data: b }">{{ fmtInt(b.netLots, { sign: true }) }}</template>
        </Column>
        <Column header="淨買金額" body-class="text-right font-mono" :pt="RIGHT">
          <template #body="{ data: b }">{{ fmtAmtK(b.netAmtK, { sign: true }) }}</template>
        </Column>
        <Column header="回吐率" body-class="text-right font-mono" :pt="RIGHT">
          <template #body="{ data: b }">
            <span :class="b.replayRate == null ? 'text-gold' : ''">{{ b.replayRate == null ? '缺' : fmtRate(b.replayRate) }}</span>
          </template>
        </Column>
        <Column header="樣本" body-class="text-right font-mono" :pt="RIGHT">
          <template #body="{ data: b }">{{ fmtInt(b.replaySamples) }}</template>
        </Column>
        <Column>
          <template #body="{ data: b }"><FlagList :flags="b.flags" /></template>
        </Column>
      </DataTable>
    </template>
  </section>
</template>

<script setup>
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import FlagList from './FlagList.vue';
import { fmtAmtK, fmtInt, fmtRate } from '../lib/format.js';

defineProps({ branches: Array });
const RIGHT = { columnHeaderContent: { class: 'justify-end' } };
</script>
