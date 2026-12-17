<template>
  <!-- 長期成績為負時的提醒（數字來自驗證報表）。放在頁面最下方，看完清單或報表再看到 -->
  <Message severity="warn" icon="pi pi-exclamation-triangle">
    <p class="font-semibold">{{ warning.title }}</p>
    <p class="mt-1 text-sm">
      {{ warning.text }}
      <a v-if="showLink" href="#" class="ml-1 underline" @click.prevent="$emit('open-report')">看驗證報表</a>
    </p>
  </Message>
</template>

<script setup>
import Message from 'primevue/message';

defineProps({
  warning: { type: Object, required: true },
  showLink: { type: Boolean, default: false },
});
defineEmits(['open-report']);
</script>
