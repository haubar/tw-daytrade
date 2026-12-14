<template>
  <section>
    <h4 class="mb-2 text-base font-bold">觀察分點</h4>
    <p v-if="!branches?.length" class="text-sm text-mute">沒有觀察分點資料。</p>
    <template v-else>
      <p class="mb-1 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
      <SimpleTable :columns="COLUMNS" :rows="branches" :row-key="(b) => b.branchName" min-width="30rem" label="觀察分點" class="text-sm">
        <template #netLots="{ row: b }">{{ fmtInt(b.netLots, { sign: true }) }}</template>
        <template #netAmtK="{ row: b }">{{ fmtAmtK(b.netAmtK, { sign: true }) }}</template>
        <template #replayRate="{ row: b }">
          <span :class="b.replayRate == null ? 'text-gold' : ''">{{ b.replayRate == null ? '缺' : fmtRate(b.replayRate) }}</span>
        </template>
        <template #replaySamples="{ row: b }">{{ fmtInt(b.replaySamples) }}</template>
        <template #flags="{ row: b }"><FlagList :flags="b.flags" /></template>
      </SimpleTable>
    </template>
  </section>
</template>

<script setup>
import FlagList from './FlagList.vue';
import SimpleTable from './SimpleTable.vue';
import { fmtAmtK, fmtInt, fmtRate } from '../lib/format.js';

defineProps({ branches: Array });
const NUM = { align: 'right', bodyClass: 'font-mono' };
const COLUMNS = [
  { key: 'branchName', header: '分點' },
  { key: 'netLots', header: '淨買（張）', ...NUM },
  { key: 'netAmtK', header: '淨買金額', ...NUM },
  { key: 'replayRate', header: '回吐率', ...NUM },
  { key: 'replaySamples', header: '樣本', ...NUM },
  { key: 'flags', header: '' },
];
</script>
