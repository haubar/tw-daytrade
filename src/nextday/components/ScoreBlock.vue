<template>
  <!-- 分數塊：小標在上、數字大字在下；窄螢幕縮字級但不換行。顏色用 PrimeVue token（經 nextday.css 對應） -->
  <div class="min-w-0 rounded-md border px-2 py-2 sm:px-3 sm:py-2.5" :class="toneBorder">
    <div class="truncate text-xs text-mute">{{ label }}</div>
    <div class="flex items-center gap-1.5 whitespace-nowrap">
      <span class="font-mono text-xl font-bold sm:text-2xl" :class="toneText">{{ value }}</span>
      <Tag v-if="tag" :value="tag" :severity="tagSeverity" class="px-1.5 py-0 text-xs" />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import Tag from 'primevue/tag';

// tone：'warn'（中）、'danger'（高）、其他為一般
const props = defineProps({ label: String, value: String, tag: String, tone: String });
const toneBorder = computed(() =>
  props.tone === 'danger' ? 'border-surge/60 bg-surge/5' : props.tone === 'warn' ? 'border-gold/50 bg-gold/5' : 'border-hairline bg-ink/40',
);
const toneText = computed(() => (props.tone === 'danger' ? 'text-surge' : props.tone === 'warn' ? 'text-gold' : 'text-paper'));
const tagSeverity = computed(() => (props.tone === 'danger' ? 'danger' : props.tone === 'warn' ? 'warn' : 'secondary'));
</script>
