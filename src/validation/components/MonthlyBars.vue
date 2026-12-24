<template>
  <figure class="vc-chart">
    <figcaption class="vc-chart-title">{{ title }}</figcaption>
    <p v-if="note" class="vc-note">{{ note }}</p>
    <ul v-if="series.length > 1" class="vc-legend" aria-label="圖例">
      <li v-for="s in series" :key="s.id"><span class="vc-swatch" :style="{ background: `var(${s.color})` }" />{{ s.name }}</li>
    </ul>

    <div ref="box" class="vc-plot" @mouseleave="active = null">
      <svg v-if="width" :width="width" :height="H" role="img" :aria-label="`${title}，逐月長條圖，數字見下方表格`">
        <!-- 格線與 y 軸 -->
        <g v-for="t in ticks" :key="t">
          <line :x1="M.l" :x2="width - M.r" :y1="y(t)" :y2="y(t)" :class="t === 0 ? 'vc-zero' : 'vc-grid'" />
          <text :x="M.l - 6" :y="y(t)" class="vc-axis" text-anchor="end" dominant-baseline="middle">{{ tickLabel(t) }}</text>
        </g>
        <!-- 每個月 -->
        <g v-for="(row, i) in rows" :key="row.month">
          <rect v-if="active === i" :x="bandX(i)" :y="M.t" :width="band" :height="H - M.t - M.b" class="vc-hl" />
          <template v-for="(s, j) in series" :key="s.id">
            <path v-if="row.values[s.id]?.avg != null" :d="barPath(i, j, row.values[s.id].avg)" :style="{ fill: `var(${s.color})` }" />
          </template>
          <text v-if="showMonthLabel(i)" :x="bandX(i) + band / 2" :y="H - M.b + 16" class="vc-axis" text-anchor="middle">{{ monthLabel(row.month, i) }}</text>
          <!-- 感應區比長條大：滑鼠或鍵盤都能看數字 -->
          <rect
            :x="bandX(i)" :y="M.t" :width="band" :height="H - M.t - M.b + 20" class="vc-hit" tabindex="0"
            :aria-label="ariaOf(row)" @mouseenter="active = i" @focus="active = i" @blur="active = null"
          />
        </g>
      </svg>
      <div v-if="active !== null && rows[active]" class="vc-tip" :style="tipStyle" role="status">
        <strong>{{ rows[active].month.replace('-', ' 年 ') }} 月</strong>
        <div v-for="s in series" :key="s.id" class="vc-tip-row">
          <span class="vc-swatch" :style="{ background: `var(${s.color})` }" />
          <span>{{ s.name }}</span>
          <span class="vc-num">{{ tipValue(rows[active].values[s.id]) }}</span>
        </div>
      </div>
    </div>

    <details class="vc-table">
      <summary>看數字</summary>
      <table>
        <thead><tr><th>月份</th><th v-for="s in series" :key="s.id">{{ s.name }}</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.month">
            <td>{{ row.month }}</td>
            <td v-for="s in series" :key="s.id" class="vc-num">{{ tipValue(row.values[s.id]) }}</td>
          </tr>
        </tbody>
      </table>
    </details>
  </figure>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { fmtPct } from '../lib/summary.js';

const props = defineProps({
  title: { type: String, required: true },
  note: { type: String, default: '' },
  /** [{ id, name, color: '--series-1' }] */
  series: { type: Array, required: true },
  /** mergeMonthly() 的輸出 */
  rows: { type: Array, required: true },
});

const H = 240;
const M = { t: 12, r: 8, b: 28, l: 52 };
const box = ref(null);
const width = ref(0);
const active = ref(null);
let ro;

onMounted(() => {
  ro = new ResizeObserver(([e]) => { width.value = Math.floor(e.contentRect.width); });
  ro.observe(box.value);
});
onBeforeUnmount(() => ro?.disconnect());

const values = computed(() => props.rows.flatMap((r) => props.series.map((s) => r.values[s.id]?.avg)).filter((v) => v != null));
const step = computed(() => {
  const span = Math.max(0, ...values.value) - Math.min(0, ...values.value) || 1;
  return [0.25, 0.5, 1, 2, 5, 10].find((s) => span / s <= 5) ?? 10;
});
const domain = computed(() => [
  Math.floor(Math.min(0, ...values.value) / step.value) * step.value,
  Math.ceil(Math.max(0, ...values.value) / step.value) * step.value || step.value,
]);
const ticks = computed(() => {
  const out = [];
  for (let t = domain.value[0]; t <= domain.value[1] + 1e-9; t += step.value) out.push(Math.round(t * 100) / 100);
  return out;
});
const y = (v) => M.t + ((domain.value[1] - v) / (domain.value[1] - domain.value[0])) * (H - M.t - M.b);
const band = computed(() => (width.value - M.l - M.r) / Math.max(1, props.rows.length));
const bandX = (i) => M.l + i * band.value;
const GAP = 2;
const barW = computed(() => Math.max(3, Math.min(24, (band.value * 0.72 - GAP * (props.series.length - 1)) / props.series.length)));

function barPath(i, j, v) {
  const n = props.series.length;
  const total = n * barW.value + (n - 1) * GAP;
  const x = bandX(i) + (band.value - total) / 2 + j * (barW.value + GAP);
  const w = barW.value;
  const y0 = y(0);
  const y1 = y(v);
  const h = Math.abs(y1 - y0);
  const r = Math.min(4, w / 2, h);
  if (h < 0.5) return `M${x},${y0 - 0.5}h${w}v1h${-w}z`;
  // 圓角只在資料端，基準線那端是直角
  return v >= 0
    ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`
    : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
}

const tickLabel = (t) => (t === 0 ? '0%' : fmtPct(t, step.value < 1 ? 2 : 0));
// 月份太多時隔月標示；每年第一個月（或第一欄）標年份
const showMonthLabel = (i) => band.value >= 34 || i % 2 === 0;
const monthLabel = (m, i) => (i === 0 || m.endsWith('-01') ? `${m.slice(2, 4)}/${Number(m.slice(5))}月` : `${Number(m.slice(5))}月`);
const tipValue = (v) => (v && v.avg != null ? `平均 ${fmtPct(v.avg)}（${v.n} 次）` : '沒有資料');
const ariaOf = (row) => `${row.month}：${props.series.map((s) => `${s.name} ${tipValue(row.values[s.id])}`).join('；')}`;

const tipStyle = computed(() => {
  const center = bandX(active.value) + band.value / 2;
  const left = center > width.value / 2;
  return left ? { right: `${width.value - center + 8}px`, top: '8px' } : { left: `${center + 8}px`, top: '8px' };
});
</script>
