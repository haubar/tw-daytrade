<script setup>
// 飆股頁的日期挑選：按鈕＋月曆。只有 dates 裡的日子能點，其他（週末、休市、沒資料）灰掉。
// 這頁不載入 PrimeVue／Tailwind，所以用純 CSS，顏色吃 surge.css 的變數（淺色、深色都跟著走）。
// 鍵盤：Enter／空白鍵開啟；方向鍵移動、PageUp／PageDown 換月、Home／End 到週首週尾、Enter 選取、Esc 關閉。
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { WEEKDAYS, clampIso, monthGrid, moveFocus, parseIso, stepIn, weekdayOf, addMonths } from '../lib/calendar.js';

const props = defineProps({
  /** 可以選的日期 'YYYY-MM-DD'，順序不拘。 */
  dates: { type: Array, default: () => [] },
  modelValue: { type: String, default: null },
  /** 給外面的 <label for> 用，指到觸發按鈕。 */
  inputId: { type: String, default: undefined },
});
const emit = defineEmits(['update:modelValue']);

const sorted = computed(() => [...props.dates].sort());
const min = computed(() => sorted.value[0] ?? null);
const max = computed(() => sorted.value[sorted.value.length - 1] ?? null);
const enabled = computed(() => new Set(props.dates));
const current = computed(() => (props.modelValue && enabled.value.has(props.modelValue) ? props.modelValue : max.value));

const open = ref(false);
const focusIso = ref(null); // 目前鍵盤停在哪一天（可能是灰的日子）
const root = ref(null);
const gridEl = ref(null);

const view = computed(() => {
  const p = parseIso(focusIso.value ?? current.value);
  return p ? { y: p.y, m: p.m } : null;
});
const weeks = computed(() => (view.value ? monthGrid(view.value.y, view.value.m) : []));
const monthLabel = computed(() => (view.value ? `${view.value.y} 年 ${view.value.m + 1} 月` : ''));
const prevDay = computed(() => stepIn(props.dates, current.value, -1));
const nextDay = computed(() => stepIn(props.dates, current.value, 1));
const prevMonthOk = computed(() => !!focusIso.value && !!min.value && addMonths(focusIso.value, -1).slice(0, 7) >= min.value.slice(0, 7));
const nextMonthOk = computed(() => !!focusIso.value && !!max.value && addMonths(focusIso.value, 1).slice(0, 7) <= max.value.slice(0, 7));

function choose(iso) {
  if (!iso || !enabled.value.has(iso)) return;
  if (iso !== props.modelValue) emit('update:modelValue', iso);
  close(true);
}

async function focusCell() {
  await nextTick();
  gridEl.value?.querySelector('[tabindex="0"]')?.focus();
}

async function openPicker() {
  if (!props.dates.length) return;
  focusIso.value = current.value;
  open.value = true;
  await focusCell();
}

function close(refocus = false) {
  open.value = false;
  if (refocus) nextTick(() => root.value?.querySelector('.sgdp-trigger')?.focus());
}

function toggle() {
  if (open.value) close();
  else openPicker();
}

function shiftMonth(n) {
  focusIso.value = clampIso(addMonths(focusIso.value, n), min.value, max.value);
  focusCell();
}

function onGridKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); close(true); return; }
  const next = moveFocus(focusIso.value, e.key);
  if (!next) return;
  e.preventDefault();
  focusIso.value = clampIso(next, min.value, max.value);
  focusCell();
}

function onDialogKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); close(true); }
}

function onOutside(e) {
  if (open.value && root.value && !root.value.contains(e.target)) close();
}
watch(open, (v) => {
  if (v) document.addEventListener('pointerdown', onOutside);
  else document.removeEventListener('pointerdown', onOutside);
});
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside));

const cellLabel = (c) => `${c.iso} ${weekdayOf(c.iso)}${enabled.value.has(c.iso) ? '' : '，沒有資料'}`;
</script>

<template>
  <div ref="root" class="sgdp">
    <div class="sgdp-row">
      <button type="button" class="sgdp-step" :disabled="!prevDay" :aria-label="prevDay ? `前一個交易日 ${prevDay}` : '沒有更早的日期'" @click="choose(prevDay)">‹</button>
      <button
        :id="inputId" type="button" class="sgdp-trigger" :disabled="!dates.length"
        aria-haspopup="dialog" :aria-expanded="open" @click="toggle"
      >
        <span class="sgdp-date">{{ current ?? '沒有資料' }}</span>
        <span v-if="current" class="sgdp-wd">{{ weekdayOf(current) }}</span>
        <span class="sgdp-caret" aria-hidden="true">▾</span>
      </button>
      <button type="button" class="sgdp-step" :disabled="!nextDay" :aria-label="nextDay ? `後一個交易日 ${nextDay}` : '已經是最新的日期'" @click="choose(nextDay)">›</button>
      <button type="button" class="sgdp-latest" :disabled="!max || current === max" :aria-label="max ? `跳到最新 ${max}` : '最新'" @click="choose(max)">最新</button>
    </div>

    <div v-if="open && view" class="sgdp-pop" role="dialog" aria-label="選擇資料日期" @keydown="onDialogKey">
      <div class="sgdp-head">
        <button type="button" class="sgdp-step" :disabled="!prevMonthOk" aria-label="上個月" @click="shiftMonth(-1)">‹</button>
        <strong class="sgdp-month" aria-live="polite">{{ monthLabel }}</strong>
        <button type="button" class="sgdp-step" :disabled="!nextMonthOk" aria-label="下個月" @click="shiftMonth(1)">›</button>
      </div>
      <table ref="gridEl" class="sgdp-grid" role="grid" :aria-label="monthLabel" @keydown="onGridKey">
        <thead>
          <tr><th v-for="w in WEEKDAYS" :key="w" scope="col" :class="{ 'is-wknd': w === '日' || w === '六' }">{{ w }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in weeks" :key="i">
            <td v-for="c in row" :key="c.iso" role="gridcell" :aria-selected="c.iso === current">
              <button
                type="button" class="sgdp-day"
                :class="{ 'is-out': !c.inMonth, 'is-off': !enabled.has(c.iso), 'is-sel': c.iso === current }"
                :tabindex="c.iso === focusIso ? 0 : -1"
                :aria-disabled="!enabled.has(c.iso)" :aria-label="cellLabel(c)" :aria-current="c.iso === max ? 'date' : undefined"
                @click="choose(c.iso)"
              >{{ c.day }}</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p class="sgdp-foot">灰色＝沒有資料（週末、休市）。方向鍵移動，Enter 選取，Esc 關閉。</p>
    </div>
  </div>
</template>

<style scoped>
.sgdp { position: relative; display: inline-block; }
.sgdp-row { display: flex; align-items: center; gap: 4px; }
.sgdp button { font: inherit; color: var(--text-primary, #191919); cursor: pointer; }
.sgdp button:disabled, .sgdp button[aria-disabled='true'] { cursor: not-allowed; }
.sgdp-trigger {
  display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 10px;
  font-size: 0.95rem; background: var(--surface-1, #fff); border: 1px solid var(--border, #e2e2de); border-radius: 6px;
}
.sgdp-trigger:hover:not(:disabled), .sgdp-trigger[aria-expanded='true'] { border-color: var(--accent, #1b64be); }
.sgdp-date { font-family: 'IBM Plex Mono', ui-monospace, monospace; }
.sgdp-wd { color: var(--text-secondary, #5f5f5f); font-size: 0.85rem; }
.sgdp-caret { color: var(--text-secondary, #5f5f5f); font-size: 0.8rem; }
.sgdp-step, .sgdp-latest {
  min-width: 40px; min-height: 40px; padding: 0 10px; font-size: 1.1rem; line-height: 1;
  background: var(--surface-1, #fff); border: 1px solid var(--border, #e2e2de); border-radius: 6px;
}
.sgdp-latest { font-size: 0.85rem; }
.sgdp-step:hover:not(:disabled), .sgdp-latest:hover:not(:disabled) { border-color: var(--accent, #1b64be); }
.sgdp-step:disabled, .sgdp-latest:disabled, .sgdp-trigger:disabled { opacity: 0.4; }

.sgdp-pop {
  position: absolute; z-index: 20; top: calc(100% + 6px); left: 0; box-sizing: border-box;
  width: min(20.5rem, calc(100vw - 28px)); padding: 10px;
  background: var(--surface-1, #fff); border: 1px solid var(--border, #e2e2de); border-radius: 10px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.18);
}
.sgdp-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.sgdp-month { font-size: 0.95rem; color: var(--text-primary, #191919); }
.sgdp-grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
.sgdp-grid th { padding: 4px 0; font-size: 0.75rem; font-weight: 600; color: var(--text-secondary, #5f5f5f); }
.sgdp-grid th.is-wknd { color: var(--up, #c62828); }
.sgdp-grid td { padding: 1px; text-align: center; }
.sgdp-day {
  width: 100%; min-height: 38px; padding: 0; font-size: 0.9rem; font-family: 'IBM Plex Mono', ui-monospace, monospace;
  background: transparent; border: 1px solid transparent; border-radius: 6px;
}
.sgdp-day:hover:not([aria-disabled='true']) { background: var(--accent-bg, #e7f0fb); border-color: var(--accent, #1b64be); }
.sgdp-day.is-out { opacity: 0.45; }
.sgdp-day.is-off { color: var(--text-secondary, #5f5f5f); opacity: 0.35; text-decoration: line-through; }
.sgdp-day.is-off.is-out { opacity: 0.2; text-decoration: none; }
.sgdp-day.is-sel { background: var(--accent, #1b64be); border-color: var(--accent, #1b64be); color: var(--surface-1, #fff); font-weight: 700; opacity: 1; }
.sgdp-day:focus-visible, .sgdp button:focus-visible { outline: 2px solid var(--accent, #1b64be); outline-offset: 1px; }
.sgdp-foot { margin: 8px 0 0; padding-top: 6px; border-top: 1px solid var(--border, #e2e2de); font-size: 0.75rem; color: var(--text-secondary, #5f5f5f); }
</style>
