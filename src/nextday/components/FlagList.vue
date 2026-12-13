<template>
  <span v-if="flags?.length" class="inline-flex flex-wrap gap-1">
    <span
      v-for="f in flags"
      :key="f"
      class="rounded-sm border px-1.5 py-px text-xs"
      :class="flagTone(f) === 'data' ? 'border-gold/60 text-gold' : 'border-surge/60 text-surge'"
      >{{ f }}</span
    >
  </span>
</template>

<script setup>
import { flagTone } from '../lib/format.js';

defineProps({ flags: Array });
</script>
