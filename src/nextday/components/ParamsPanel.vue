<template>
  <section class="rounded-md border border-hairline bg-panel p-4 text-sm">
    <h2 class="font-display text-lg">參數（唯讀）</h2>
    <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt class="text-mute">這天訊號使用的參數版本</dt>
      <dd class="font-mono">{{ day?.configVersion ?? '—' }}</dd>
      <dt class="text-mute">目前設定檔版本</dt>
      <dd class="font-mono">
        {{ config?.version ?? '—' }}
        <span v-if="configSample" class="text-gold">（範例資料）</span>
        <span v-else-if="config?.version && day?.configVersion && config.version !== day.configVersion" class="text-gold">
          （與這天訊號不同）
        </span>
      </dd>
    </dl>
    <p class="mt-3 text-mute">所有門檻與權重都是起始假設，尚未回測。第一版只能檢視，修改請改 config/nextday.json。</p>
    <details v-if="config && !configSample" class="mt-3">
      <summary class="cursor-pointer text-gold">完整設定</summary>
      <pre class="mt-2 overflow-x-auto rounded-sm bg-ink p-2 font-mono text-xs">{{ JSON.stringify(config, null, 2) }}</pre>
    </details>
  </section>
</template>

<script setup>
defineProps({ config: Object, configSample: Boolean, day: Object });
</script>
