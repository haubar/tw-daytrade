<template>
  <main class="sg">
    <SiteNav current="surge" class="sg-sitenav" />
    <header class="sg-head">
      <h1>飆股（波段）</h1>
      <p class="sg-lede">用每天收盤後的資料，找出符合 3 個回測有效條件的股票；這是波段（幾天到幾週）用的，不是當沖。</p>
    </header>

    <aside class="sg-risk" aria-labelledby="sg-risk-title">
      <h2 id="sg-risk-title"><span aria-hidden="true">⚠</span> 先看風險</h2>
      <ul>
        <li>賺錢靠少數大漲股，照規則出場的勝率只有三成左右，多數時候是小賠出場。</li>
        <li>買進後 20 天內，平均會先回檔 {{ drawdownRange }}，要撐得住才拿得到後面的漲幅。</li>
        <li>連續漲停的股票，隔天可能根本買不到。</li>
        <li>回測期間 {{ bt.from.slice(0, 4) }}～{{ bt.to.slice(0, 4) }} 整體偏多頭，空頭年效果可能變差。</li>
        <li>這一頁只是篩選結果，不構成投資建議。</li>
      </ul>
    </aside>

    <p v-if="mock" class="sg-mock" role="status">
      目前顯示範例資料（{{ day?.date }}），讀不到即時資料時才會這樣。
    </p>

    <!-- 一、當天名單 -->
    <section class="sg-section" aria-labelledby="sg-list-title">
      <h2 id="sg-list-title">當天符合條件的股票</h2>

      <div class="sg-toolbar">
        <div class="sg-field">
          <label for="sg-date">資料日期</label>
          <select id="sg-date" v-model="date" :disabled="!dates.length" @change="loadDay(date)">
            <option v-for="d in datesDesc" :key="d" :value="d">{{ d }}</option>
          </select>
        </div>
        <div class="sg-chips" role="group" aria-label="依條件篩選">
          <button
            v-for="f in filters" :key="f.id" type="button" class="sg-chip"
            :aria-pressed="filter === f.id" @click="filter = f.id"
          >{{ f.label }} <span class="sg-chip-n">{{ f.n }}</span></button>
        </div>
      </div>

      <details class="sg-rules">
        <summary>三個條件是什麼？</summary>
        <dl>
          <template v-for="c in conditions" :key="c.id">
            <dt>{{ cmap[c.id].mark }} {{ c.name }}</dt>
            <dd>{{ c.rule }}</dd>
          </template>
        </dl>
        <p>同一檔股票可能同時符合好幾個條件（②一定也符合③）。標「新」的是 10 天內第一次符合，「持續」是前幾天就出現過。</p>
      </details>

      <p v-if="dayLoading" class="sg-note" role="status">讀取中…</p>
      <p v-else-if="dayError" class="sg-error" role="alert">{{ dayError }}</p>
      <template v-else-if="day">
        <p class="sg-note">
          {{ day.date }} 共 {{ day.count }} 檔<template v-if="filter !== 'all'">，目前只看 {{ cmap[filter].mark }} {{ cmap[filter].name }}：{{ shownPicks.length }} 檔</template>。
          出場線是 {{ cfg.exit.maDays }} 日線，每天會跟著移動，請每天收盤後再看一次。
        </p>
        <p v-if="!shownPicks.length" class="sg-note sg-box">這一天沒有符合條件的股票。</p>

        <div v-else class="sg-picks">
          <div class="sg-pick sg-pick-head" aria-hidden="true">
            <span>股票／條件</span><span>收盤</span><span>量</span><span>法人</span><span>漲停</span><span>出場線</span><span>連結</span>
          </div>
          <article v-for="p in shownPicks" :key="p.code" class="sg-pick">
            <div class="sg-c-id">
              <h3><span class="sg-code">{{ p.code }}</span> {{ p.name }}<span class="sg-market">{{ p.market === 'TPEx' ? '上櫃' : '上市' }}</span></h3>
              <ul class="sg-badges" aria-label="符合的條件">
                <li v-for="b in badgesOf(p, cmap)" :key="b.id" class="sg-badge" :class="{ 'is-new': b.isNew }">
                  {{ b.mark }} {{ b.name }}<span class="sg-badge-tag">{{ b.isNew ? '新' : '持續' }}</span>
                </li>
              </ul>
            </div>
            <div class="sg-c-price">
              <span class="sg-lbl">收盤</span>
              <span class="sg-num sg-big">{{ fmtPrice(p.close) }}</span>
              <span class="sg-num" :class="tone(p.changePct)">{{ fmtPct(p.changePct) }}</span>
            </div>
            <div class="sg-c-vol">
              <span class="sg-lbl">成交量</span>
              <span><strong class="sg-num">{{ p.volRatio?.toFixed(1) ?? '—' }}</strong> 倍均量</span>
              <span class="sg-sub sg-num">{{ fmtLots(p.volume) }} 張</span>
            </div>
            <div class="sg-c-inst">
              <span class="sg-lbl">法人</span>
              <span :class="{ 'sg-muted': !instText(p, cfg.inst.days).has }">{{ instText(p, cfg.inst.days).label }}</span>
              <span class="sg-sub">{{ instText(p, cfg.inst.days).detail }}</span>
            </div>
            <div class="sg-c-lu">
              <span class="sg-lbl">{{ cfg.limitUp.days }} 天內漲停</span>
              <span><strong class="sg-num">{{ p.limitUps10 ?? 0 }}</strong> 根</span>
            </div>
            <p class="sg-c-exit"><span class="sg-lbl">出場線</span>{{ exitText(p) }}</p>
            <div class="sg-c-links">
              <a :href="buildStockViewUrl(p.code)">K 線圖</a>
              <a v-if="p.onNextday" :href="`/nextday.html#nd-card-${p.code}`">看隔日沖卡片</a>
            </div>
          </article>
        </div>
      </template>
    </section>

    <!-- 二、回測成績 -->
    <section class="sg-section" aria-labelledby="sg-bt-title">
      <h2 id="sg-bt-title">這些條件過去的成績</h2>
      <p class="sg-note">
        回測期間 {{ bt.from }} ～ {{ bt.to }}。{{ bt.entry }}（不是訊號當天），收盤跌破 {{ cfg.exit.maDays }} 日線就出場、最多抱 {{ cfg.exit.maxDays }} 個交易日，已扣成本 {{ cfg.exit.costPct }}%。
      </p>
      <div class="sg-scroll" tabindex="0" role="region" aria-label="回測成績表，可左右捲動">
        <table class="sg-table">
          <thead>
            <tr>
              <th scope="col">條件</th>
              <th scope="col">次數</th>
              <th scope="col">20 天內曾漲 20%</th>
              <th scope="col">20 天平均漲幅</th>
              <th scope="col">20 天內平均最大回檔</th>
              <th scope="col">照規則出場平均</th>
              <th scope="col">出場賺的比例</th>
              <th v-for="y in years" :key="y" scope="col">{{ y }} 出場平均</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in bt.rows" :key="r.id" :class="{ 'is-ref': r.id === 'baseline' }">
              <th scope="row">{{ r.id === 'baseline' ? r.name : `${cmap[r.id]?.mark} ${cmap[r.id]?.name}` }}</th>
              <td class="sg-num">{{ r.n.toLocaleString('en-US') }}</td>
              <td class="sg-num">{{ r.surgeRate.toFixed(1) }}%</td>
              <td class="sg-num" :class="tone(r.avg20)">{{ fmtPct(r.avg20, 1) }}</td>
              <td class="sg-num is-down">{{ fmtPct(r.maxDrawdown20, 1) }}</td>
              <td class="sg-num" :class="tone(r.exitAvg)">{{ fmtPct(r.exitAvg, 1) }}</td>
              <td class="sg-num">{{ r.exitWinRate }}%</td>
              <td v-for="y in years" :key="y" class="sg-num" :class="tone(r.byYear?.[y])">{{ fmtPct(r.byYear?.[y], 1) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <dl class="sg-glossary">
        <dt>次數</dt><dd>回測期間出現幾次訊號。同一檔同一條件 10 天內只算第一次。</dd>
        <dt>20 天內曾漲 20%</dt><dd>買進後 20 個交易日內，最高曾經比買進價漲 20% 以上的比例（就是「飆股」的定義）。</dd>
        <dt>20 天平均漲幅</dt><dd>買進後一直抱 20 個交易日，平均漲跌多少（沒扣成本）。</dd>
        <dt>20 天內平均最大回檔</dt><dd>這 20 天裡，從買進價最多曾經跌掉多少的平均。數字越負，過程越驚險。</dd>
        <dt>照規則出場平均</dt><dd>收盤跌破 {{ cfg.exit.maDays }} 日線就賣、最多抱 {{ cfg.exit.maxDays }} 天，每次平均賺賠多少（已扣成本）。</dd>
        <dt>出場賺的比例</dt><dd>照規則出場後，有賺錢的次數占多少。</dd>
        <dt>對照</dt><dd>不挑條件、所有成交量夠大的股票隨便買，用來比較條件有沒有用。</dd>
      </dl>
    </section>

    <!-- 三、最近追蹤 -->
    <section class="sg-section" aria-labelledby="sg-track-title">
      <h2 id="sg-track-title">最近 {{ cfg.trackDays }} 天的訊號後來怎麼樣</h2>
      <p v-if="trackError" class="sg-error" role="alert">{{ trackError }}</p>
      <template v-else-if="track">
        <p class="sg-note">
          {{ track.from }} ～ {{ track.to }} 出現的訊號（每檔每個條件只算第一次），照同樣規則：隔天收盤買進、跌破 {{ cfg.exit.maDays }} 日線出場，報酬已扣成本。
          次數少的時候很容易受運氣影響，只當參考。
        </p>
        <div class="sg-sum">
          <div v-for="c in conditions" :key="c.id" class="sg-sum-card">
            <h3>{{ cmap[c.id].mark }} {{ c.name }}</h3>
            <dl>
              <div><dt>已出場</dt><dd class="sg-num">{{ track.summary?.[c.id]?.exited ?? 0 }} 次</dd></div>
              <div><dt>平均</dt><dd class="sg-num" :class="tone(track.summary?.[c.id]?.avg)">{{ fmtPct(track.summary?.[c.id]?.avg) }}</dd></div>
              <div><dt>賺的比例</dt><dd class="sg-num">{{ track.summary?.[c.id]?.winRate == null ? '—' : `${Math.round(track.summary[c.id].winRate)}%` }}</dd></div>
            </dl>
          </div>
        </div>

        <div class="sg-toolbar">
          <div class="sg-chips" role="group" aria-label="追蹤清單依條件篩選">
            <button
              v-for="f in trackFilters" :key="f.id" type="button" class="sg-chip"
              :aria-pressed="trackFilter === f.id" @click="trackFilter = f.id; trackAll = false"
            >{{ f.label }} <span class="sg-chip-n">{{ f.n }}</span></button>
          </div>
        </div>

        <div class="sg-scroll sg-track-wrap" tabindex="0" role="region" aria-label="最近訊號追蹤表">
          <table class="sg-table sg-track">
            <thead>
              <tr>
                <th scope="col">訊號日</th>
                <th scope="col">股票</th>
                <th scope="col">條件</th>
                <th scope="col">狀態</th>
                <th scope="col">買進</th>
                <th scope="col">報酬</th>
                <th scope="col">最高曾漲</th>
                <th scope="col">天數</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in shownTrack" :key="`${r.date}-${r.code}`" :class="`st-${r.status}`">
                <td class="sg-num sg-t-date" data-label="訊號日">{{ r.date.slice(5) }}</td>
                <th scope="row" class="sg-t-stock"><a :href="buildStockViewUrl(r.code)">{{ r.code }} {{ r.name }}</a></th>
                <td class="sg-t-cond" data-label="條件">{{ r.conditions.map((id) => cmap[id]?.mark).join('') }}</td>
                <td class="sg-t-status"><span class="sg-status" :class="STATUS[r.status]?.cls">{{ STATUS[r.status]?.label ?? r.status }}</span></td>
                <td class="sg-num sg-t-after" data-label="買進">{{ r.entryPrice == null ? '—' : `${r.entryDate.slice(5)} ${fmtPrice(r.entryPrice)}` }}</td>
                <td class="sg-num sg-t-after" data-label="報酬" :class="tone(r.returnPct)">{{ trackReturnText(r) }}</td>
                <td class="sg-num sg-t-after" data-label="最高曾漲" :class="tone(r.maxPct)">{{ fmtPct(r.maxPct) }}</td>
                <td class="sg-num sg-t-after" data-label="天數">{{ r.status === 'waiting' ? '—' : r.days }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="trackRows.length > TRACK_LIMIT" type="button" class="sg-more" @click="trackAll = !trackAll">
          {{ trackAll ? '收起' : `顯示全部 ${trackRows.length} 筆` }}
        </button>
        <p class="sg-note">「最高曾漲」是買進後到出場（或到今天）收盤最高曾經比買進價高多少。「持有中」的報酬是用最新收盤算的，還沒實現。</p>
      </template>
      <p v-else class="sg-note" role="status">讀取中…</p>
    </section>
  </main>
</template>

<script setup>
import SiteNav from '../components/SiteNav.vue';
import { computed, onMounted, ref } from 'vue';
import cfg from '../../config/surge.json';
import { buildStockViewUrl } from '../config.js';
import {
  STATUS, badgesOf, conditionMap, exitText, filterBy, fmtLots, fmtPct, fmtPrice, instText, pickDate, tone, trackReturnText,
} from './lib/view.js';

const API = '/.netlify/functions/surge-data';
const TRACK_LIMIT = 40;

const conditions = cfg.conditions;
const cmap = conditionMap(conditions);
const bt = cfg.backtest;
const years = computed(() => [...new Set(bt.rows.flatMap((r) => Object.keys(r.byYear ?? {})))].sort());
const drawdownRange = (() => {
  const v = bt.rows.filter((r) => r.id !== 'baseline').map((r) => Math.abs(r.maxDrawdown20));
  return `${Math.floor(Math.min(...v))}～${Math.floor(Math.max(...v))}%`;
})();

const mock = ref(false);
const dates = ref([]);
const date = ref(null);
const day = ref(null);
const dayLoading = ref(true);
const dayError = ref('');
const track = ref(null);
const trackError = ref('');
const filter = ref('all');
const trackFilter = ref('all');
const trackAll = ref(false);
const dayCache = new Map();

async function getJson(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function useMock() {
  const [d, t] = await Promise.all([import('./mock/sample-day.json'), import('./mock/sample-track.json')]);
  mock.value = true;
  day.value = d.default;
  dates.value = [d.default.date];
  date.value = d.default.date;
  track.value = t.default;
  dayLoading.value = false;
}

async function loadDay(d) {
  if (!d) return;
  const url = new URL(window.location.href);
  url.searchParams.set('date', d);
  history.replaceState(null, '', url);
  if (dayCache.has(d)) { dayError.value = ''; day.value = dayCache.get(d); return; }
  dayLoading.value = true;
  dayError.value = '';
  try {
    const doc = await getJson(`${API}?date=${encodeURIComponent(d)}`);
    dayCache.set(d, doc);
    if (date.value === d) day.value = doc;
  } catch {
    dayError.value = `${d} 的名單暫時讀不到，請稍後再試或換一天。`;
    day.value = null;
  } finally {
    dayLoading.value = false;
  }
}

onMounted(async () => {
  let index;
  try {
    index = await getJson(API);
    if (!Array.isArray(index?.dates) || !index.dates.length) throw new Error('empty');
  } catch {
    await useMock();
    return;
  }
  dates.value = index.dates;
  date.value = pickDate(index.dates, new URLSearchParams(window.location.search).get('date'), index.latest);
  getJson(`${API}?type=track`)
    .then((t) => { track.value = t; })
    .catch(() => { trackError.value = '最近訊號的追蹤暫時讀不到（不代表沒有訊號）。'; });
  await loadDay(date.value);
});

const datesDesc = computed(() => [...dates.value].reverse());
const picks = computed(() => day.value?.picks ?? []);
const shownPicks = computed(() => filterBy(picks.value, filter.value));
const filters = computed(() => [
  { id: 'all', label: '全部', n: picks.value.length },
  ...conditions.map((c) => ({ id: c.id, label: `${cmap[c.id].mark} ${c.name}`, n: day.value?.counts?.[c.id] ?? filterBy(picks.value, c.id).length })),
]);

const allTrack = computed(() => track.value?.rows ?? []);
const trackRows = computed(() => filterBy(allTrack.value, trackFilter.value));
const shownTrack = computed(() => (trackAll.value ? trackRows.value : trackRows.value.slice(0, TRACK_LIMIT)));
const trackFilters = computed(() => [
  { id: 'all', label: '全部', n: allTrack.value.length },
  ...conditions.map((c) => ({ id: c.id, label: `${cmap[c.id].mark} ${c.name}`, n: filterBy(allTrack.value, c.id).length })),
]);
</script>
