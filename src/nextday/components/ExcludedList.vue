<template>
  <Card v-if="excluded?.length" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
    <template #content>
      <h3 class="text-sm">
        排除的候選 <span class="font-mono text-xs text-mute">({{ excluded.length }})</span>
        <span class="ml-1 text-xs text-mute">符合候選池條件，但不能操作</span>
      </h3>
      <DataTable :value="sorted" data-key="code" class="mt-2 text-sm">
        <Column field="code" header="代號" body-class="font-mono" />
        <Column header="名稱">
          <template #body="{ data: e }">{{ e.name || '—' }}</template>
        </Column>
        <Column field="reason" header="原因" body-class="text-gold" />
      </DataTable>
    </template>
  </Card>
</template>

<script setup>
import { computed } from 'vue';
import Card from 'primevue/card';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';

const props = defineProps({ excluded: Array });
const sorted = computed(() => [...(props.excluded ?? [])].sort((a, b) => String(a.code).localeCompare(String(b.code))));
</script>
