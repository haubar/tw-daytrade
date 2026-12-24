<template>
  <span v-if="flags?.length" class="inline-flex flex-wrap items-center gap-1.5">
    <Tag
      v-for="f in flags"
      :key="f"
      v-tooltip.top="flagHint(f) ?? undefined"
      :severity="SEVERITY[flagTone(f)]"
      :value="f"
      class="text-xs"
    />
    <span v-if="flags.includes('試行門檻')" class="basis-full text-xs text-gold">{{ flagHint('試行門檻') }}</span>
    <span v-if="flags.includes('只看放空')" class="basis-full text-xs text-mute">{{ flagHint('只看放空') }}</span>
  </span>
</template>

<script setup>
import Tag from 'primevue/tag';
import { flagHint, flagTone } from '../lib/format.js';

defineProps({ flags: Array });
const SEVERITY = { info: 'info', data: 'warn', risk: 'danger' };
</script>
