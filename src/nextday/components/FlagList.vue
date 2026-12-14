<template>
  <span v-if="flags?.length" class="inline-flex flex-wrap gap-1">
    <span
      v-for="f in flags"
      :key="f"
      class="rounded-sm border px-1.5 py-px text-xs"
      :class="flagTone(f) === 'data' ? 'border-gold/60 text-gold' : 'border-surge/60 text-surge'"
      :title="flagHint(f) ?? undefined"
      >{{ f }}</span
    >
    <span v-if="flags.includes('試行門檻')" class="basis-full text-xs text-gold">{{ flagHint('試行門檻') }}</span>
  </span>
</template>

<script setup>
import { flagHint, flagTone } from '../lib/format.js';

defineProps({ flags: Array });
</script>
