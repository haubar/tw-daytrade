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
      <div class="grid grid-cols-3 gap-3">
        <div class="nd-stat"><span>當沖筆數</span><b>{{ result.totals.all.count }}</b></div>
        <div class="nd-stat"><span>你的估計淨損益</span><b :class="tone(result.totals.all.net)">{{ yuan(result.totals.all.net) }}</b></div>
        <div class="nd-stat"><span>清單內／清單外</span><b>{{ result.totals.onList.count }}／{{ result.totals.offList.count }}</b></div>
      </div>

      <!-- 每檔：前一晚的預測 vs 隔天的預測 -->
      <Card v-for="r in rows" :key="r.code" :pt="{ body: { class: 'p-4 sm:p-5 gap-0' } }">
        <template #content>
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-lg font-bold">{{ r.code }} {{ r.name }}</h3>
            <Tag :severity="r.compare.onList ? 'info' : 'secondary'" :value="r.compare.onList ? '前一晚清單內' : '前一晚清單外'" />
          </div>

          <!-- 結論：隔天能不能做 -->
          <div class="nd-verdict mt-3" :class="`is-${r.cmp.verdict.tone}`">
            <i :class="r.cmp.verdict.tone === 'go' ? 'pi pi-check-circle' : r.cmp.verdict.tone === 'stop' ? 'pi pi-ban' : 'pi pi-question-circle'" aria-hidden="true" />
            <div>
              <p class="text-lg font-bold">{{ r.cmp.verdict.title }}</p>
              <p class="text-sm">{{ r.cmp.verdict.detail }}</p>
            </div>
          </div>

          <!-- 比較表 -->
          <div class="mt-3 overflow-x-auto">
            <table class="nd-cmp w-full text-sm">
              <thead>
                <tr><th scope="col" class="sr-only">項目</th><th scope="col">{{ r.cmp.cols[0] }}</th><th scope="col">{{ r.cmp.cols[1] }}</th><th scope="col">變化</th></tr>
              </thead>
              <tbody>
                <tr v-for="x in r.cmp.rows" :key="x.label">
                  <th scope="row">{{ x.label }}</th>
                  <td>{{ x.prev }}</td>
                  <td class="font-bold">{{ x.next }}</td>
                  <td class="whitespace-nowrap" :class="x.change.includes('變好') ? 'text-surge' : x.change.includes('變差') ? 'text-ebb' : 'text-mute'">
                    {{ x.change.split(' ')[0] }}<span v-if="x.change.split(' ')[1]" class="block font-mono text-xs">{{ x.change.split(' ')[1] }}</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <ul class="mt-3 list-disc space-y-1 pl-5 text-sm">
            <li v-for="(n, i) in r.cmp.notes" :key="i">{{ n }}</li>
          </ul>

          <details class="mt-3 text-sm">
            <summary class="cursor-pointer text-(--nd-accent)">詳細說明與完整卡片</summary>
            <ul class="mt-2 list-disc space-y-1 pl-5">
              <li v-for="(x, i) in r.explain" :key="i">{{ x }}</li>
            </ul>
            <div v-if="r.prediction?.available" class="mt-3">
              <p class="font-bold">{{ r.cmp.cols[0] }}</p>
              <SignalCard class="mt-1" :signal="r.prediction.signal" :outcome="r.predictionOutcome" :trade-date="r.prediction.tradeDate" :signal-date="r.prediction.date" />
            </div>
            <div v-if="r.nextPrediction?.available" class="mt-3">
              <p class="font-bold">{{ r.cmp.cols[1] }}</p>
              <SignalCard class="mt-1" :signal="r.nextPrediction.signal" :trade-date="r.nextPrediction.tradeDate" :signal-date="r.nextPrediction.date" />
            </div>
          </details>
        </template>
      </Card>

      <p class="text-xs text-mute">
        手續費以 {{ result.cost.feeRatePct }}% × {{ result.cost.feeDiscount === 1 ? '無折扣' : `${+(result.cost.feeDiscount * 10).toFixed(2)} 折` }}估算（每邊最低 {{ result.cost.minFee }} 元），當沖證交稅 {{ result.cost.dayTradeTaxPct }}%；實際以日對帳單為準。
        「照規則」的結果只用日線（開高低收）近似，看不到盤中先後順序。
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
import { buildCompare } from '../lib/compare.js';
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

const rows = computed(() =>
  (result.value?.rows ?? []).map((r) => ({ ...r, cmp: buildCompare(r, { todayListReady: result.value.todayListReady, historyDays: result.value.historyDays }) })),
);

const yuan = (v) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v)).toLocaleString('en-US')} 元`);
const tone = (v) => (v > 0 ? 'text-surge' : v < 0 ? 'text-ebb' : '');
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
.nd-verdict {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  border: 1px solid var(--p-content-border-color);
  border-left-width: 4px;
  border-radius: 8px;
  padding: 10px 14px;
}
.nd-verdict > i {
  font-size: 1.4rem;
  margin-top: 2px;
}
.nd-verdict.is-go {
  border-left-color: var(--nd-surge, #d03b3b);
}
.nd-verdict.is-stop,
.nd-verdict.is-unknown {
  border-left-color: var(--p-text-muted-color);
}
.nd-cmp th,
.nd-cmp td {
  padding: 6px 10px 6px 0;
  text-align: left;
  vertical-align: top;
  border-top: 1px solid var(--p-content-border-color);
}
.nd-cmp thead th {
  border-top: 0;
  font-weight: 400;
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}
.nd-cmp tbody th {
  font-weight: 400;
  color: var(--p-text-muted-color);
  white-space: nowrap;
}
</style>
