<template>
  <!--
    日期挑選：◀ 日曆 ▶ 最新。2026-12-27 回測資料要補到 2024 年（約 700 個交易日），原生下拉太長，改日曆。
    沒有資料的日子（週末、休市、沒有訊號）在日曆上不能點；◀ ▶ 只會跳到有資料的日子。
  -->
  <div class="flex items-center gap-1">
    <Button
      v-tooltip.bottom="prev ? `前一天：${prev}` : null"
      icon="pi pi-chevron-left"
      text
      rounded
      severity="secondary"
      :disabled="!prev"
      :aria-label="prev ? `前一天 ${prev}` : '沒有更早的日期'"
      @click="go(prev)"
    />
    <DatePicker
      :model-value="picked"
      :input-id="inputId"
      date-format="yy-mm-dd"
      :manual-input="false"
      show-icon
      icon-display="input"
      :min-date="minDate"
      :max-date="maxDate"
      :disabled-dates="disabledDates"
      :disabled="!dates.length"
      :pt="{ pcInputText: { root: { class: 'w-36 font-mono text-sm' } } }"
      @update:model-value="(d) => go(dateToIso(d))"
    >
      <template #date="{ date: cell }">
        <span class="nd-cal-day">
          {{ cell.day }}
          <span v-if="markOf(cell)" class="nd-cal-dot" :class="`is-${markOf(cell)}`" aria-hidden="true" />
        </span>
      </template>
      <template #footer>
        <p class="mt-2 border-t border-[var(--p-content-border-color)] pt-2 text-xs text-mute">
          <template v-if="marks">
            <span class="nd-cal-dot is-done mr-1 align-middle" aria-hidden="true" />已對答案
            <span class="nd-cal-dot is-pending ml-3 mr-1 align-middle" aria-hidden="true" />還沒對答案<br />
          </template>
          灰色＝沒有資料（週末、休市{{ marks ? '或沒有訊號' : '' }}）。點上方的月份、年份可以快速跳到別的月。
        </p>
      </template>
    </DatePicker>
    <Button
      v-tooltip.bottom="next ? `後一天：${next}` : null"
      icon="pi pi-chevron-right"
      text
      rounded
      severity="secondary"
      :disabled="!next"
      :aria-label="next ? `後一天 ${next}` : '已經是最新的日期'"
      @click="go(next)"
    />
    <Button
      label="最新"
      text
      size="small"
      :disabled="!dates.length || modelValue === dates[0]"
      :aria-label="dates.length ? `跳到最新 ${dates[0]}` : '最新'"
      @click="go(dates[0])"
    />
  </div>
</template>

<script setup>
import { computed, defineAsyncComponent } from 'vue';
import Button from 'primevue/button';
// DatePicker 約 110 kB（含時間選擇等用不到的部分），拆成另一個檔案，不讓主檔超過 500 kB
import { dateToIso, isoToDate, missingDates, stepDate } from '../lib/dates.js';

const DatePicker = defineAsyncComponent(() => import('primevue/datepicker'));

const props = defineProps({
  /** 可以選的日期 'YYYY-MM-DD'，新到舊。 */
  dates: { type: Array, default: () => [] },
  modelValue: { type: String, default: null },
  inputId: { type: String, default: undefined },
  /** 選填：{ 'YYYY-MM-DD': 'done' | 'pending' }，在日曆格子上加小點。 */
  marks: { type: Object, default: null },
});
const emit = defineEmits(['update:modelValue']);

const picked = computed(() => isoToDate(props.modelValue));
const minDate = computed(() => isoToDate(props.dates[props.dates.length - 1]));
const maxDate = computed(() => isoToDate(props.dates[0]));
const disabledDates = computed(() => missingDates(props.dates).map(isoToDate));
const prev = computed(() => stepDate(props.dates, props.modelValue, -1));
const next = computed(() => stepDate(props.dates, props.modelValue, 1));

function markOf(cell) {
  return cell.selectable ? (props.marks?.[dateToIso(cell)] ?? null) : null;
}

function go(d) {
  if (d && d !== props.modelValue) emit('update:modelValue', d);
}
</script>
