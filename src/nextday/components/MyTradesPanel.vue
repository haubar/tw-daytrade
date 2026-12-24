<template>
  <!-- 我的交易：貼上當天的成交回報，跟前一晚的預測比較（2026-12-25 克拉克要求：只分析、不保存） -->
  <section class="space-y-5">
    <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
      <template #content>
        <h2 class="font-bold"><i class="pi pi-file-edit mr-1.5 text-sm" aria-hidden="true" />我的交易 vs 前一晚的預測</h2>
        <p class="mt-1 text-sm text-mute">
          從券商的成交回報複製「成交時間、委託單號、股號…」那幾欄貼上，選交易日後按「分析」。
          <strong>只分析、不保存</strong>：關掉頁面就沒有了，伺服器不會留下你的成交資料。
        </p>

        <div class="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3">
          <div>
            <label for="mt-date" class="block text-sm text-mute">交易日</label>
            <select id="mt-date" v-model="date" class="nd-select mt-1 min-w-40 font-mono text-sm">
              <option v-for="d in tradeDates" :key="d" :value="d">{{ d }}</option>
            </select>
          </div>
          <div>
            <label for="mt-fee" class="block text-sm text-mute">手續費折扣（預設 2.8 折；清空＝不打折）</label>
            <input id="mt-fee" v-model="feeText" inputmode="decimal" class="nd-select mt-1 w-28 font-mono text-sm" placeholder="不打折" />
            <span class="ml-1 text-sm text-mute">折</span>
          </div>
        </div>
        <label for="mt-text" class="mt-4 block text-sm text-mute">成交回報</label>
        <textarea
          id="mt-text"
          v-model="text"
          rows="8"
          class="nd-select mt-1 w-full font-mono text-xs sm:text-sm"
          placeholder="成交時間    委託單號    股號    股票名稱    類別    股數    單價    價金&#10;09:01:00    B0001    1234    範例    現買    1,000    100    100,000"
        />
        <div class="mt-3 flex flex-wrap items-center gap-3">
          <Button icon="pi pi-chart-bar" label="分析" :loading="busy" :disabled="!text.trim() || !date" @click="run" />
          <Button v-if="result" text size="small" label="清除" @click="clear" />
          <span v-if="feeInvalid" class="text-sm text-gold">折扣請填 0.1～10 之間的數字</span>
        </div>
        <Message v-if="error" class="mt-3" severity="error" size="small" variant="simple">{{ error }}</Message>
      </template>
    </Card>

    <template v-if="result && !result.error">
      <Message v-if="!result.listFound" severity="warn" size="small" variant="simple">
        找不到 {{ result.date }} 前一晚的清單（訊號日 {{ result.signalDate ?? '—' }}），全部當成清單外比較。
      </Message>
      <Message v-if="result.marketMissing" severity="warn" size="small" variant="simple">{{ result.date }} 的收盤行情還沒收集，系統規則暫時無法比較。</Message>
      <p v-if="result.skippedLines" class="text-xs text-mute">有 {{ result.skippedLines }} 行看不懂，已略過。</p>

      <!-- 總結 -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="nd-stat"><span>當沖筆數</span><b>{{ result.totals.all.count }}</b></div>
        <div class="nd-stat"><span>你的估計淨損益</span><b :class="tone(result.totals.all.net)">{{ yuan(result.totals.all.net) }}</b></div>
        <div class="nd-stat"><span>同樣股票照系統規則</span><b :class="tone(result.systemTotal)">{{ yuan(result.systemTotal) }}</b></div>
        <div class="nd-stat"><span>清單內／清單外</span><b>{{ result.totals.onList.count }}／{{ result.totals.offList.count }}</b></div>
      </div>
      <p class="text-xs text-mute">
        「照系統規則」：用你同樣的金額，開盤買、跌 {{ stopPct }}% 停損、收盤賣，扣成本後大約多少；系統這天不會進場的算 0。
        前一晚清單：{{ result.signalDate ?? '—' }}（{{ result.listSize }} 檔）。
      </p>

      <!-- 每檔：你 vs 系統規則 -->
      <figure v-if="chartRows.length" class="nd-figure">
        <figcaption class="font-bold">每檔損益：你 vs 系統規則</figcaption>
        <ul class="mt-1 flex gap-4 text-sm">
          <li><i class="nd-sw" style="background: var(--nd-s1)" />你</li>
          <li><i class="nd-sw" style="background: var(--nd-s2)" />系統規則</li>
        </ul>
        <div class="mt-2 space-y-2">
          <div v-for="r in chartRows" :key="r.code" class="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm">
            <span class="truncate">{{ r.code }} {{ r.name }}</span>
            <div class="space-y-1">
              <div v-for="b in r.bars" :key="b.id" class="relative h-4" :title="`${b.label}：${yuan(b.value)}`">
                <span class="absolute top-0 h-4 w-px bg-(--p-content-border-color)" style="left: 50%" />
                <span
                  class="absolute top-0 h-4 rounded-sm"
                  :style="{ background: `var(${b.color})`, width: `${b.width}%`, left: b.value >= 0 ? '50%' : `${50 - b.width}%` }"
                />
                <!-- 數字放在 0 軸的另一側，不壓在長條上 -->
                <span class="absolute top-0 whitespace-nowrap font-mono text-xs leading-4" :style="b.value >= 0 ? { right: 'calc(50% + 6px)' } : { left: 'calc(50% + 6px)' }">{{ yuan(b.value) }}</span>
              </div>
            </div>
          </div>
        </div>
      </figure>

      <section v-for="r in result.rows" :key="r.code" class="space-y-4">
      <Card :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-bold">{{ r.code }} {{ r.name }}</h3>
            <Tag :severity="r.compare.onList ? 'info' : 'secondary'" :value="r.compare.onList ? `清單內・${positionLabel(r.compare.position)}` : '清單外'" />
          </div>
          <PriceLevels
            v-if="r.next"
            class="mt-3"
            :fills="r.fills"
            :next="r.next"
            :band="bandOf(r)"
            :stop-line="r.next.open * (1 - stopPct / 100)"
          />
          <div class="mt-3 overflow-x-auto">
            <table class="w-full text-sm">
              <thead class="text-mute"><tr><th class="py-1 pr-3 text-left font-normal"></th><th class="py-1 pr-3 text-left font-normal">你實際做的</th><th class="py-1 text-left font-normal">系統規則{{ r.compare.hypothetical ? '（假設）' : '' }}</th></tr></thead>
              <tbody class="divide-y divide-(--p-content-border-color)">
                <tr>
                  <th class="py-1.5 pr-3 text-left font-normal text-mute">進場</th>
                  <td class="py-1.5 pr-3">{{ r.buyCount }} 筆，均價 <span class="font-mono">{{ px(r.buyAvg) }}</span></td>
                  <td class="py-1.5">{{ sysEntry(r) }}</td>
                </tr>
                <tr>
                  <th class="py-1.5 pr-3 text-left font-normal text-mute">出場</th>
                  <td class="py-1.5 pr-3">{{ r.sellCount }} 筆，均價 <span class="font-mono">{{ px(r.sellAvg) }}</span>{{ r.lastTime ? `，${r.lastTime}` : '' }}</td>
                  <td class="py-1.5">{{ sysExit(r) }}</td>
                </tr>
                <tr>
                  <th class="py-1.5 pr-3 text-left font-normal text-mute">損益</th>
                  <td class="py-1.5 pr-3 font-bold" :class="tone(r.net)">{{ r.dayTrade ? `${yuan(r.net)}（${pct(r.netPct)}）` : `未平倉 ${r.openShares.toLocaleString('en-US')} 股` }}</td>
                  <td class="py-1.5 font-bold" :class="tone(r.systemYuan)">{{ r.systemYuan === null ? '—' : `${yuan(r.systemYuan)}（${pct(r.compare.system?.entered ? r.compare.system.netPct : 0)}）` }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
            <li v-for="(x, i) in r.explain" :key="i">{{ x }}</li>
          </ul>
          <p v-if="r.next" class="mt-2 text-xs text-mute">
            當天行情：開 {{ px(r.next.open) }}・高 {{ px(r.next.high) }}・低 {{ px(r.next.low) }}・收 {{ px(r.next.close) }}
          </p>

          <!-- 這檔過去的紀錄 -->
          <p class="mt-3 text-sm">
            <i class="pi pi-history mr-1 text-xs text-mute" aria-hidden="true" />過去 {{ result.historyDays }} 個訊號日，這檔上清單 {{ r.history.listed }} 次<template v-if="r.history.entered">
              ，照系統規則進場 {{ r.history.entered }} 次、賺 {{ r.history.wins }} 次，平均每次
              <span class="font-mono" :class="tone(r.history.avgNetPct)">{{ pct(r.history.avgNetPct) }}</span></template>。
            <span v-if="r.history.entered && r.history.entered < 10" class="text-mute">（次數很少，只能參考）</span>
          </p>
        </template>
      </Card>

      <!-- 前一晚的預測（跟每日清單同一張卡片） -->
      <div v-if="r.prediction?.available">
        <h3 class="font-bold">
          <i class="pi pi-calendar mr-1.5 text-sm" aria-hidden="true" />前一晚（{{ r.prediction.date }}）對 {{ r.prediction.tradeDate }} 的預測
          <span class="ml-1 text-xs font-normal text-mute">{{ r.prediction.computed ? '不在清單上，用同一套條件自己算' : '清單上的原始預測' }}</span>
        </h3>
        <PoolChecks class="mt-2" :pool="r.prediction.pool" :excluded="r.prediction.excluded" :on-list="r.prediction.onList" />
        <SignalCard class="mt-2" :signal="r.prediction.signal" :outcome="r.predictionOutcome" :trade-date="r.prediction.tradeDate" :signal-date="r.prediction.date" />
      </div>

      <!-- 隔天的預測：用交易當天收盤後的資料、同一套條件 -->
      <div v-if="r.nextPrediction?.available">
        <h3 class="font-bold">
          <i class="pi pi-forward mr-1.5 text-sm" aria-hidden="true" />隔天（{{ r.nextPrediction.tradeDate }}）的預測
          <span class="ml-1 text-xs font-normal text-mute">用 {{ r.nextPrediction.date }} 收盤後的資料{{ r.nextPrediction.computed ? '自己算（不在清單上）' : '，清單上的預測' }}</span>
        </h3>
        <p v-if="!result.todayListReady" class="mt-1 text-xs text-mute">{{ r.nextPrediction.date }} 的清單還沒算出來（交易日 18:45 以後才有），這是先用收盤資料試算的。</p>
        <p v-if="branchBuyText(r.nextPrediction)" class="mt-1 text-sm">{{ branchBuyText(r.nextPrediction) }}</p>
        <PoolChecks class="mt-2" :pool="r.nextPrediction.pool" :excluded="r.nextPrediction.excluded" :on-list="r.nextPrediction.onList" />
        <SignalCard class="mt-2" :signal="r.nextPrediction.signal" :trade-date="r.nextPrediction.tradeDate" :signal-date="r.nextPrediction.date" />
      </div>
      <p v-else-if="r.nextPrediction" class="text-sm text-mute">隔天的預測：{{ r.nextPrediction.reason }}</p>
      </section>

      <p class="text-xs text-mute">
        手續費以 {{ result.cost.feeRatePct }}% × {{ result.cost.feeDiscount === 1 ? '無折扣' : `${+(result.cost.feeDiscount * 10).toFixed(2)} 折` }}估算（每邊最低 {{ result.cost.minFee }} 元），當沖證交稅 {{ result.cost.dayTradeTaxPct }}%；實際以日對帳單為準。
        系統規則只用日線（開高低收）近似，看不到盤中先後順序。
      </p>
    </template>
    <Message v-else-if="result?.error" severity="warn" size="small" variant="simple">{{ result.error }}</Message>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { analyzeMyTrades, tradeDateOptions } from '../lib/api.js';
import { entryPrices, positionLabel, riskLabel } from '../lib/format.js';
import PoolChecks from './PoolChecks.vue';
import PriceLevels from './PriceLevels.vue';
import SignalCard from './SignalCard.vue';

const props = defineProps({
  index: { type: Object, default: null },
  stopPct: { type: Number, default: 3 },
});
defineEmits(['open-card']);

const tradeDates = computed(() => tradeDateOptions(props.index));
const date = ref(null);
watch(tradeDates, (d) => { if (!date.value && d.length) date.value = d[0]; }, { immediate: true });

// 手續費折扣只是偏好設定，存在這台裝置的瀏覽器（不是成交資料）
// 預設 2.8 折（電子下單常見折扣，2026-12-25 克拉克指定）；自己改過就用改過的
const FEE_KEY = 'nd-my-trades-fee';
const DEFAULT_FEE_TEXT = '2.8';
const feeText = ref(localStorage.getItem(FEE_KEY) ?? DEFAULT_FEE_TEXT);
const feeDiscount = computed(() => {
  const v = Number(String(feeText.value).trim());
  if (!String(feeText.value).trim()) return 1;
  return Number.isFinite(v) && v >= 0.1 && v <= 10 ? Math.round(v * 1000) / 10000 : null; // 2.8 → 0.28（避免浮點誤差）
});
const feeInvalid = computed(() => feeDiscount.value === null);
watch(feeText, (v) => localStorage.setItem(FEE_KEY, v));

const text = ref('');
const busy = ref(false);
const error = ref('');
const result = ref(null);

async function run() {
  if (feeInvalid.value) return;
  busy.value = true;
  error.value = '';
  const r = await analyzeMyTrades({ date: date.value, text: text.value, feeDiscount: feeDiscount.value });
  busy.value = false;
  if (r.error) {
    error.value = r.error;
    result.value = null;
  } else result.value = r.data;
}

function clear() {
  text.value = '';
  result.value = null;
  error.value = '';
}

const chartRows = computed(() => {
  const rows = (result.value?.rows ?? []).filter((r) => r.dayTrade);
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r.net ?? 0), Math.abs(r.systemYuan ?? 0)]));
  return rows.map((r) => ({
    code: r.code,
    name: r.name,
    bars: [
      { id: 'mine', label: '你', value: r.net, color: '--nd-s1' },
      { id: 'sys', label: '系統規則', value: r.systemYuan ?? 0, color: '--nd-s2' },
    ].map((b) => ({ ...b, width: (Math.abs(b.value) / max) * 50 })),
  }));
});

/** 前一晚預測的開盤進場區間（清單外的股票也有，因為是用同一套條件算的；不操作的沒有）。 */
function bandOf(r) {
  const p = r.prediction?.signal?.entry ? entryPrices(r.prediction.signal) : null;
  return p && p.openLo != null && p.openHi != null ? { lo: p.openLo, hi: p.openHi } : null;
}

/** 觀察分點在這天有沒有買：有的話隔天可能出貨。 */
function branchBuyText(pred) {
  const bs = (pred?.signal?.branches ?? []).filter((b) => (b.netLots ?? 0) > 0 || (b.netAmtK ?? 0) > 0);
  if (!bs.length) return '';
  return `${pred.date} 有 ${bs.length} 家隔日沖觀察分點買超（${bs.map((b) => b.branchName).join('、')}）：這些分點習慣隔天賣出，隔天可能有出貨壓力。`;
}

const px = (v) => (v === null || v === undefined ? '—' : Number(v.toFixed(2)).toLocaleString('en-US'));
const pct = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`);
const yuan = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('en-US')} 元`);
const tone = (v) => (v > 0 ? 'text-surge' : v < 0 ? 'text-ebb' : '');
const sysEntry = (r) => {
  const s = r.compare.system;
  if (!s) return '沒有行情';
  return s.entered ? `開盤 ${px(s.open)} 買進` : `不進場（${s.skipReason}）`;
};
const sysExit = (r) => {
  const s = r.compare.system;
  if (!s?.entered) return '—';
  return s.stopped ? `跌到 ${px(r.diff?.stopLine)} 停損` : `收盤 ${px(s.close)} 賣出`;
};
</script>

<style scoped>
.nd-stat {
  border: 1px solid var(--p-content-border-color);
  border-radius: 8px;
  padding: 8px 12px;
  background: var(--p-content-background);
}
.nd-stat span {
  display: block;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}
.nd-stat b {
  font-size: 1.1rem;
}
.nd-figure {
  margin: 0;
  border: 1px solid var(--p-content-border-color);
  border-radius: 8px;
  padding: 12px 14px;
  background: var(--p-content-background);
  /* dataviz 預設類別色（淺／深各一組） */
  --nd-s1: #257de0;
  --nd-s2: #f47230;
}
@media (prefers-color-scheme: dark) {
  .nd-figure {
    --nd-s1: #338ced;
    --nd-s2: #e76624;
  }
}
.nd-sw {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  margin-right: 6px;
}
</style>
