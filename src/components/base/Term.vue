<script setup>
// Term.vue — 名詞解釋：虛線底線的詞，滑鼠移上去看 title，點一下（手機）在下方展開說明。
import { computed, ref } from 'vue';
import { GLOSSARY } from '../../utils/watchlistAnalysis.js';

const props = defineProps({
  term: { type: String, required: true },
  label: { type: String, default: '' },
});

const open = ref(false);
const text = computed(() => GLOSSARY[props.term] ?? '');
</script>

<template>
  <span v-if="text">
    <button
      type="button"
      class="cursor-help border-0 border-b border-dotted border-current bg-transparent p-0 text-inherit [font:inherit]"
      :title="text"
      :aria-expanded="open"
      @click.stop="open = !open"
    >{{ label || term }}</button>
    <span v-if="open" class="my-1 block rounded border border-hairline bg-ink px-2 py-1.5 text-left text-[0.75rem] font-normal leading-relaxed text-mute" role="note">
      <strong class="text-paper">{{ term }}</strong>：{{ text }}
    </span>
  </span>
  <span v-else>{{ label || term }}</span>
</template>
