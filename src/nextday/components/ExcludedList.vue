<template>
  <section v-if="excluded?.length" class="rounded-lg border border-hairline bg-panel p-4 sm:p-5">
    <h3 class="text-sm">
      排除的候選 <span class="font-mono text-xs text-mute">({{ excluded.length }})</span>
      <span class="ml-1 text-xs text-mute">符合候選池條件，但不能操作</span>
    </h3>
    <ul class="mt-2 divide-y divide-hairline text-sm">
      <li v-for="e in sorted" :key="e.code" class="flex flex-wrap gap-x-3 py-2.5">
        <span class="font-mono">{{ e.code }}</span>
        <span>{{ e.name || '—' }}</span>
        <span class="text-gold">{{ e.reason }}</span>
      </li>
    </ul>
  </section>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({ excluded: Array });
const sorted = computed(() => [...(props.excluded ?? [])].sort((a, b) => String(a.code).localeCompare(String(b.code))));
</script>
