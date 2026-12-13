<template>
  <details class="rounded-md border border-hairline bg-panel p-3 text-sm">
    <summary class="cursor-pointer text-gold">名詞解釋（第一次看請先展開）</summary>
    <dl class="mt-2 space-y-2">
      <div v-for="g in items" :key="g.term">
        <dt class="font-bold">{{ g.term }}</dt>
        <dd class="text-mute">{{ g.text }}</dd>
      </div>
    </dl>
  </details>
</template>

<script setup>
import { computed } from 'vue';
import { GLOSSARY } from '../lib/glossary.js';

const props = defineProps({ terms: Array });
const items = computed(() => (props.terms ? GLOSSARY.filter((g) => props.terms.includes(g.term)) : GLOSSARY));
</script>
