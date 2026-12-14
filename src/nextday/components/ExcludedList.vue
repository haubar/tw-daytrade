<template>
  <Card v-if="excluded?.length" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
      <h3 class="text-sm">
        排除的候選 <span class="font-mono text-xs text-mute">({{ excluded.length }})</span>
        <span class="ml-1 text-xs text-mute">符合候選池條件，但不能操作</span>
      </h3>
      <SimpleTable :columns="COLUMNS" :rows="sorted" :row-key="(e) => e.code" label="排除的候選" class="mt-2 text-sm">
        <template #name="{ row: e }">{{ e.name || '—' }}</template>
      </SimpleTable>
    </template>
  </Card>
</template>

<script setup>
import { computed } from 'vue';
import Card from 'primevue/card';
import SimpleTable from './SimpleTable.vue';

const props = defineProps({ excluded: Array });
const COLUMNS = [
  { key: 'code', header: '代號', bodyClass: 'font-mono' },
  { key: 'name', header: '名稱' },
  { key: 'reason', header: '原因', bodyClass: 'text-gold' },
];
const sorted = computed(() => [...(props.excluded ?? [])].sort((a, b) => String(a.code).localeCompare(String(b.code))));
</script>
