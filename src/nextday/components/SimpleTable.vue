<template>
  <!-- 輕量表格：外觀照 PrimeVue DataTable（顏色、框線用 PrimeVue token，樣式在 nextday.css 的 .nd-table），
       但不帶分頁、篩選、虛擬捲動，打包小很多。手機上外層可以左右滑。 -->
  <div class="overflow-x-auto" role="region" :aria-label="label" tabindex="0">
    <table class="nd-table w-full" :style="minWidth ? { minWidth } : undefined">
      <thead>
        <tr>
          <th
            v-for="c in columns"
            :key="c.key"
            scope="col"
            :class="[c.align === 'right' ? 'text-right' : 'text-left', c.headerClass, c.frozen ? 'nd-frozen' : '']"
          >
            {{ c.header }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(row, i) in rows" :key="rowKey ? rowKey(row) : i" :class="rowClass ? rowClass(row) : ''">
          <td
            v-for="c in columns"
            :key="c.key"
            :class="[c.align === 'right' ? 'text-right' : '', c.bodyClass, c.frozen ? 'nd-frozen' : '']"
          >
            <slot :name="c.key" :row="row">{{ row[c.field ?? c.key] }}</slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup>
/**
 * columns：[{ key, header, field?, align?: 'right', headerClass?, bodyClass?, frozen? }]
 * 每欄的內容可以用同名 slot 自訂：<template #key="{ row }">…</template>
 */
defineProps({
  columns: { type: Array, required: true },
  rows: { type: Array, default: () => [] },
  rowKey: Function,
  rowClass: Function,
  minWidth: String,
  label: String,
});
</script>
