<template>
  <!-- 價位對照圖：你每一筆買賣（時間 × 價格），對照當天開高低收與前一晚預測的進場區間、停損 -->
  <figure class="pl-fig">
    <figcaption class="text-sm font-bold">價位對照：你的買賣 vs 預測</figcaption>
    <ul class="pl-legend" aria-label="圖例">
      <li><i class="pl-dot" style="background: var(--pl-buy)" />你買進</li>
      <li><i class="pl-dot" style="background: var(--pl-sell)" />你賣出</li>
      <li v-if="band"><i class="pl-band-sw" />預測的開盤進場區間</li>
      <li v-if="stopLine != null"><i class="pl-line-sw" style="border-color: var(--pl-stop)" />系統停損</li>
    </ul>
    <div ref="box" class="relative">
      <svg v-if="width" :width="width" :height="H" role="img" :aria-label="aria">
        <!-- 預測的開盤進場區間 -->
        <rect v-if="band" :x="M.l" :width="plotW" :y="y(band.hi)" :height="Math.max(1, y(band.lo) - y(band.hi))" class="pl-band" />
        <!-- 價位線：直接標名稱 -->
        <g v-for="l in lines" :key="l.id">
          <line :x1="M.l" :x2="M.l + plotW" :y1="y(l.v)" :y2="y(l.v)" :class="l.cls" />
          <text :x="M.l + plotW + 4" :y="labelY(l)" class="pl-lab" dominant-baseline="middle">{{ l.name }} {{ fmt(l.v) }}</text>
        </g>
        <!-- 時間軸 -->
        <g v-for="t in timeTicks" :key="t.label">
          <line :x1="x(t.sec)" :x2="x(t.sec)" :y1="M.t" :y2="H - M.b" class="pl-grid" />
          <text :x="x(t.sec)" :y="H - M.b + 14" text-anchor="middle" class="pl-ax">{{ t.label }}</text>
        </g>
        <!-- 成交點：外圈留底色，重疊時看得出來 -->
        <g v-for="(f, i) in fills" :key="i" tabindex="0" :aria-label="tip(f)" @mouseenter="active = i" @mouseleave="active = null" @focus="active = i" @blur="active = null">
          <circle :cx="x(sec(f.time))" :cy="y(f.price)" r="12" fill="transparent" />
          <circle :cx="x(sec(f.time))" :cy="y(f.price)" r="5" :style="{ fill: f.side === 'buy' ? 'var(--pl-buy)' : 'var(--pl-sell)' }" class="pl-mark" />
        </g>
      </svg>
      <div v-if="active !== null" class="pl-tip" :style="tipStyle">{{ tip(fills[active]) }}</div>
    </div>
    <details class="mt-1 text-xs">
      <summary class="cursor-pointer text-(--nd-accent)">看數字</summary>
      <table class="mt-1 w-full">
        <tbody>
          <tr v-for="(f, i) in fills" :key="i"><td class="font-mono">{{ f.time }}</td><td>{{ f.side === 'buy' ? '買進' : '賣出' }}</td><td class="text-right font-mono">{{ fmt(f.price) }}</td><td class="text-right">{{ (f.shares / 1000).toLocaleString('en-US') }} 張</td></tr>
          <tr v-for="l in lines" :key="l.id" class="text-mute"><td colspan="2">{{ l.name }}</td><td class="text-right font-mono">{{ fmt(l.v) }}</td><td /></tr>
          <tr v-if="band" class="text-mute"><td colspan="2">預測的開盤進場區間</td><td class="text-right font-mono" colspan="2">{{ fmt(band.lo) }}～{{ fmt(band.hi) }}</td></tr>
        </tbody>
      </table>
    </details>
  </figure>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

const props = defineProps({
  fills: { type: Array, required: true },
  /** { open, high, low, close } */
  next: { type: Object, default: null },
  band: { type: Object, default: null },
  stopLine: { type: Number, default: null },
});

const H = 220;
const M = { t: 10, r: 92, b: 24, l: 8 };
const box = ref(null);
const width = ref(0);
const active = ref(null);
let ro;
onMounted(() => {
  ro = new ResizeObserver(([e]) => (width.value = Math.floor(e.contentRect.width)));
  ro.observe(box.value);
});
onBeforeUnmount(() => ro?.disconnect());

const sec = (t) => t.split(':').map(Number).reduce((a, v, i) => a + v * [3600, 60, 1][i], 0);
const T0 = sec('09:00:00');
const T1 = sec('13:30:00');
const plotW = computed(() => Math.max(10, width.value - M.l - M.r));
const x = (s) => M.l + ((Math.min(T1, Math.max(T0, s)) - T0) / (T1 - T0)) * plotW.value;

const lines = computed(() => {
  const n = props.next ?? {};
  return [
    { id: 'high', name: '最高', v: n.high, cls: 'pl-ref' },
    { id: 'open', name: '開盤', v: n.open, cls: 'pl-open' },
    { id: 'close', name: '收盤', v: n.close, cls: 'pl-close' },
    { id: 'low', name: '最低', v: n.low, cls: 'pl-ref' },
    { id: 'stop', name: '停損', v: props.stopLine, cls: 'pl-stop' },
  ].filter((l) => typeof l.v === 'number');
});
const domain = computed(() => {
  const vs = [...props.fills.map((f) => f.price), ...lines.value.map((l) => l.v), props.band?.lo, props.band?.hi].filter((v) => typeof v === 'number');
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const pad = (hi - lo || hi * 0.01) * 0.08;
  return [lo - pad, hi + pad];
});
const y = (v) => M.t + ((domain.value[1] - v) / (domain.value[1] - domain.value[0])) * (H - M.t - M.b);
// 名稱標籤太近時往下推，避免重疊
const labelYs = computed(() => {
  const sorted = [...lines.value].sort((a, b) => y(a.v) - y(b.v));
  const out = new Map();
  let last = -Infinity;
  for (const l of sorted) {
    const yy = Math.max(y(l.v), last + 12);
    out.set(l.id, yy);
    last = yy;
  }
  return out;
});
const labelY = (l) => labelYs.value.get(l.id);
const timeTicks = [
  { label: '9:00', sec: sec('09:00:00') },
  { label: '10:00', sec: sec('10:00:00') },
  { label: '11:00', sec: sec('11:00:00') },
  { label: '12:00', sec: sec('12:00:00') },
  { label: '13:30', sec: sec('13:30:00') },
];
const fmt = (v) => (typeof v === 'number' ? Number(v.toFixed(2)).toLocaleString('en-US') : '—');
const tip = (f) => `${f.time} ${f.side === 'buy' ? '買進' : '賣出'} ${fmt(f.price)}（${(f.shares / 1000).toLocaleString('en-US')} 張）`;
const tipStyle = computed(() => {
  const f = props.fills[active.value];
  const cx = x(sec(f.time));
  return { top: `${Math.max(0, y(f.price) - 34)}px`, ...(cx > width.value / 2 ? { right: `${width.value - cx + 8}px` } : { left: `${cx + 8}px` }) };
});
const aria = computed(() => `價位對照圖：${props.fills.length} 筆成交，開盤 ${fmt(props.next?.open)}、收盤 ${fmt(props.next?.close)}，數字見下方表格`);
</script>

<style scoped>
.pl-fig {
  margin: 0;
  /* dataviz 預設類別色（淺／深）；停損用狀態色，不跟類別色重複 */
  --pl-buy: #257de0;
  --pl-sell: #f47230;
  --pl-stop: #d03b3b;
  --pl-band: rgb(37 125 224 / 0.12);
}
@media (prefers-color-scheme: dark) {
  .pl-fig {
    --pl-buy: #338ced;
    --pl-sell: #e76624;
    --pl-stop: #eb6263;
    --pl-band: rgb(51 140 237 / 0.18);
  }
}
.pl-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 14px;
  margin: 4px 0;
  font-size: 0.8rem;
}
.pl-legend li {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pl-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
}
.pl-band-sw {
  width: 14px;
  height: 9px;
  background: var(--pl-band);
  border: 1px solid var(--pl-buy);
}
.pl-line-sw {
  width: 14px;
  border-top: 2px dashed;
}
svg {
  display: block;
  overflow: visible;
}
.pl-band {
  fill: var(--pl-band);
}
.pl-grid {
  stroke: var(--p-content-border-color);
  stroke-width: 1;
}
.pl-ref {
  stroke: var(--p-text-muted-color);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}
.pl-open {
  stroke: var(--p-text-color);
  stroke-width: 1.5;
}
.pl-close {
  stroke: var(--p-text-color);
  stroke-width: 1.5;
  stroke-dasharray: 6 3;
}
.pl-stop {
  stroke: var(--pl-stop);
  stroke-width: 2;
  stroke-dasharray: 5 3;
}
.pl-mark {
  stroke: var(--p-content-background);
  stroke-width: 2;
}
.pl-lab,
.pl-ax {
  fill: var(--p-text-muted-color);
  font-size: 11px;
}
.pl-tip {
  position: absolute;
  pointer-events: none;
  white-space: nowrap;
  font-size: 0.75rem;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--p-content-border-color);
  background: var(--p-content-background);
  box-shadow: 0 4px 12px rgb(0 0 0 / 0.15);
}
g[tabindex]:focus-visible circle.pl-mark {
  stroke: var(--nd-accent);
}
</style>
