<template>
  <Accordion :value="null">
    <AccordionPanel value="glossary">
      <AccordionHeader>名詞解釋（第一次看請先展開）</AccordionHeader>
      <AccordionContent>
        <dl class="space-y-3 text-sm">
          <div v-for="g in items" :key="g.term">
            <dt class="font-bold">{{ g.term }}</dt>
            <dd class="text-mute">{{ g.text }}</dd>
          </div>
        </dl>
      </AccordionContent>
    </AccordionPanel>
  </Accordion>
</template>

<script setup>
import { computed } from 'vue';
import Accordion from 'primevue/accordion';
import AccordionContent from 'primevue/accordioncontent';
import AccordionHeader from 'primevue/accordionheader';
import AccordionPanel from 'primevue/accordionpanel';
import { GLOSSARY } from '../lib/glossary.js';

const props = defineProps({ terms: Array });
const items = computed(() => (props.terms ? GLOSSARY.filter((g) => props.terms.includes(g.term)) : GLOSSARY));
</script>
