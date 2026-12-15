<template>
  <section>
    <h4 class="mb-1 text-base font-bold">觀察分點</h4>
    <p class="mb-2 text-xs text-mute">今天這些分點買賣了這檔。前三大加粗；標「約」的是用收盤價換算的估計值。</p>
    <p v-if="!branches?.length" class="text-sm text-mute">沒有觀察分點資料。</p>
    <template v-else>
      <p class="mb-1 text-xs text-mute sm:hidden">表格可以左右滑動 →</p>
      <SimpleTable :columns="COLUMNS" :rows="rows" :row-key="(b) => b.branchName" :row-class="rowClass" min-width="30rem" label="觀察分點" class="text-sm">
        <template #net="{ row: b }">
          <span :class="netSign(b) > 0 ? 'text-surge' : netSign(b) < 0 ? 'text-ebb' : ''">
            {{ netSign(b) > 0 ? '買 ' : netSign(b) < 0 ? '賣 ' : '' }}{{ netLabel(b, close) ?? '—' }}
          </span>
        </template>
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
import { computed } from 'vue';
import FlagList from './FlagList.vue';
import SimpleTable from './SimpleTable.vue';
import { fmtInt, fmtRate } from '../lib/format.js';
import { compareNet, netLabel, netSign } from '../lib/branches.js';

const props = defineProps({ branches: Array, close: Number });
const NUM = { align: 'right', bodyClass: 'font-mono whitespace-nowrap' };
const COLUMNS = [
  { key: 'branchName', header: '分點' },
  { key: 'net', header: '淨買賣（張／金額）', ...NUM },
  { key: 'replayRate', header: '回吐率', ...NUM },
  { key: 'replaySamples', header: '樣本', ...NUM },
  { key: 'flags', header: '' },
];
const rows = computed(() => [...(props.branches ?? [])].sort((a, b) => compareNet(a, b, props.close)));
const top = computed(() => new Set(rows.value.slice(0, 3).filter((b) => netSign(b) !== 0).map((b) => b.branchName)));
const rowClass = (b) => (top.value.has(b.branchName) ? 'font-bold' : '');
</script>
