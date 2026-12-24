<template>
  <!-- 候選池條件逐項檢查：為什麼有／沒有上清單 -->
  <div class="rounded-md border border-(--p-content-border-color) px-3 py-2 text-sm">
    <p class="text-xs text-mute">
      {{ onList ? '有上清單：候選池條件都符合' : excluded ? `沒上清單：被排除（${excluded}）` : pool?.inPool ? '候選池條件都符合' : '沒上清單：下面打 ✕ 的條件沒過' }}
    </p>
    <ul class="mt-1 grid gap-x-4 gap-y-0.5 sm:grid-cols-2">
      <li v-for="c in pool?.checks ?? []" :key="c.label" class="flex gap-1.5">
        <span :class="c.pass === true ? 'text-ebb' : c.pass === false ? 'text-surge font-bold' : 'text-mute'" aria-hidden="true">{{ c.pass === true ? '✓' : c.pass === false ? '✕' : '?' }}</span>
        <span>
          <span class="sr-only">{{ c.pass === true ? '符合' : c.pass === false ? '不符合' : '不確定' }}：</span>{{ c.label }}
          <span class="text-xs text-mute">（{{ c.detail }}）</span>
        </span>
      </li>
    </ul>
  </div>
</template>

<script setup>
defineProps({
  pool: { type: Object, default: null },
  excluded: { type: String, default: null },
  onList: { type: Boolean, default: false },
});
</script>
