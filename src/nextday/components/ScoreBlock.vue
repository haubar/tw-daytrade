<template>
  <!-- 分數塊：圖示＋小標在上、數字大字在下；窄螢幕縮字級但不換行。
       tone：good（藍）、warn（黃）、danger（紅），門檻由 lib/format.js 的 scoreTone 依設定檔判斷 -->
  <div class="min-w-0 rounded-md border px-2 py-2 sm:px-3 sm:py-2.5" :class="TONE[tone]?.box ?? 'border-hairline bg-ink/40'">
    <div class="flex items-center gap-1 truncate text-xs text-mute">
      <i v-if="icon" :class="[icon, TONE[tone]?.text]" class="text-xs" aria-hidden="true" />{{ label }}
    </div>
    <div class="flex items-center gap-1.5 whitespace-nowrap">
      <span class="font-mono text-xl font-bold sm:text-2xl" :class="TONE[tone]?.text ?? 'text-paper'">{{ value }}</span>
      <Tag v-if="tag" :value="tag" :severity="TONE[tone]?.severity ?? 'secondary'" class="px-1.5 py-0 text-xs" />
    </div>
  </div>
</template>

<script setup>
import Tag from 'primevue/tag';

defineProps({ label: String, icon: String, value: String, tag: String, tone: String });
const TONE = {
  good: { box: 'border-hairline bg-ink/40', text: 'text-(--nd-accent)', severity: 'info' },
  warn: { box: 'border-gold/50 bg-gold/5', text: 'text-gold', severity: 'warn' },
  danger: { box: 'border-surge/60 bg-surge/5', text: 'text-surge', severity: 'danger' },
};
</script>
