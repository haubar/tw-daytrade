<template>
  <main class="sg">
    <SiteNav current="surge" class="sg-sitenav" />
    <header class="sg-head">
      <h1>飆股賭場 <span class="sg-h1-tag">波段</span></h1>
      <p class="sg-lede">每天<strong>收盤後</strong>，挑出可能飆起來的股票。用在<strong>波段（幾天到幾週）</strong>，<strong>不是當沖</strong>。</p>
    </header>

    <aside class="sg-risk" aria-labelledby="sg-risk-title">
      <h2 id="sg-risk-title"><span aria-hidden="true">⚠</span> 先看風險</h2>
      <ul>
        <li><strong>勝率只有三成</strong>：賺錢靠少數大漲股，多數時候是小賠出場。</li>
        <li><strong>會先回檔 {{ drawdownRange }}</strong>：買進後 20 天內平均會先跌這麼多，要撐得住。</li>
        <li><strong>漲停可能買不到</strong>：連續漲停的股票，隔天常常掛不進去。</li>
        <li><strong>空頭年可能失效</strong>：回測的 {{ bt.from.slice(0, 4) }}～{{ bt.to.slice(0, 4) }} 整體偏多頭。</li>
        <li><strong>不是投資建議</strong>：這頁只是篩選結果。</li>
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
            <dd v-html="richText(c.rule)"></dd>
          </template>
        </dl>
        <p>同一檔可能<strong>同時符合好幾個</strong>條件（符合②就一定也符合③）。</p>
      </details>

      <p v-if="dayLoading" class="sg-note" role="status">讀取中…</p>
      <p v-else-if="dayError" class="sg-error" role="alert">{{ dayError }}</p>
      <template v-else-if="day">
        <p class="sg-note">
          {{ day.date }} 共 {{ day.count }} 檔<template v-if="filter !== 'all'">，目前只看 {{ cmap[filter].mark }} {{ cmap[filter].name }}：{{ shownPicks.length }} 檔</template>。
          「出場線」是什麼？<a href="#sg-exit-help">看說明</a>
        </p>
        <p v-if="!shownPicks.length" class="sg-note sg-box">這一天沒有符合條件的股票。</p>

        <div v-else>
          <div class="sg-focus" role="status">
            <p class="sg-focus-main">
              <template v-for="(g, k) in groups" :key="g.id"><template v-if="k">、</template><span :class="`sg-fc v-${g.id}`">{{ g.label }} <strong class="sg-num">{{ g.picks.length }}</strong> 檔</span></template>
            </p>
            <ul class="sg-focus-sub">
              <li><strong>結論怎麼來</strong>：照過去兩年同類股票的成績分組，條件見下方<a href="#sg-howto-title">怎麼判斷</a>。</li>
              <li><strong>沒有一組適合放空</strong>：連漲停 4 根以上的，之後 10～20 天平均還是漲。</li>
            </ul>
          </div>

          <section class="sg-howto" aria-labelledby="sg-howto-title">
            <h3 id="sg-howto-title">怎麼判斷「可以追」還是「別追」</h3>
            <ul class="sg-howto-intro">
              <li><strong>怎麼看</strong>：先看股票符合哪個條件（①②③），再照下表給結論。</li>
              <li><strong>表裡的數字</strong>：{{ bt.from }}～{{ bt.to }} 每天名單上每一檔，<strong>隔天收盤買、跌破出場線就賣</strong>，已扣成本 {{ cfg.exit.costPct }}%。</li>
            </ul>
            <div class="sg-scroll" tabindex="0" role="region" aria-label="判斷條件表">
              <table class="sg-table">
                <thead>
                  <tr><th scope="col">結論</th><th scope="col">判斷條件</th><th scope="col">過去次數</th><th scope="col">出場平均</th><th scope="col">賺的比例</th><th v-for="y in years" :key="y" scope="col">{{ y }}</th></tr>
                </thead>
                <tbody>
                  <tr v-for="l in V.levels" :key="l.id" :class="`v-${l.id}`">
                    <th scope="row"><span class="sg-verdict">{{ l.label }}</span></th>
                    <td class="sg-wrap" v-html="richText(l.rule)"></td>
                    <td class="sg-num">{{ l.n.toLocaleString('en-US') }}</td>
                    <td class="sg-num" :class="tone(l.exitAvg)">{{ fmtPct(l.exitAvg, 1) }}</td>
                    <td class="sg-num">{{ l.winRate }}%</td>
                    <td v-for="y in years" :key="y" class="sg-num" :class="tone(l.byYear?.[y])">{{ fmtPct(l.byYear?.[y], 1) }}</td>
                  </tr>
                  <tr class="is-ref"><th scope="row">對照</th><td class="sg-wrap">不挑條件、隨便買成交量夠大的股票</td><td class="sg-num">—</td><td class="sg-num is-down">{{ fmtPct(baseline.exitAvg, 1) }}</td><td class="sg-num">{{ baseline.exitWinRate }}%</td><td v-for="y in years" :key="y" class="sg-num" :class="tone(baseline.byYear?.[y])">{{ fmtPct(baseline.byYear?.[y], 1) }}</td></tr>
                </tbody>
              </table>
            </div>
            <div id="sg-exit-help" class="sg-exit-help">
              <h4>出場線是什麼</h4>
              <p class="sg-def"><strong>出場線 ＝ {{ cfg.exit.maDays }} 日線</strong>（最近 {{ cfg.exit.maDays }} 個交易日收盤價的平均）</p>
              <ul>
                <li><strong>怎麼賣</strong>：哪天<strong>收盤</strong>跌破就賣；盤中跌破、收盤站回來不算。</li>
                <li><strong>會跟著漲</strong>：股價漲，出場線也墊高，<strong>自動鎖住部分獲利</strong>。</li>
                <li><strong>每天會變</strong>：卡片上的價位是<strong>今天收盤</strong>算的，明天要再看一次。</li>
                <li><strong>最多抱 {{ cfg.exit.maxDays }} 天</strong>：一直沒跌破，第 {{ cfg.exit.maxDays }} 天收盤也賣。</li>
                <li><strong>離出場線 X%</strong>：看錯時<strong>大約要賠這麼多</strong>才會出場，<strong>越小越安全</strong>。</li>
              </ul>
            </div>
            <ul>
              <li><strong>漲停根數</strong>：10 個交易日內（含今天）漲 {{ cfg.limitUp.minPct }}% 以上的天數。<strong>2～3 根最好</strong>，<strong>{{ V.skipMinLimitUps }} 根以上</strong>之後平均只打平。</li>
              <li><strong>離出場線</strong>：強勢連板 <strong>{{ V.chaseMaxGapPct }}% 以內 → 可以追</strong>，<strong>超過 → 小量追</strong>。</li>
              <li><strong>處置股 → 一律別追</strong>：分盤撮合、可能要先付款，買賣受限（<strong>這條沒回測</strong>）。</li>
              <li><strong>沒有「放空」</strong>：四組之後平均都還在漲，放空會賠。</li>
              <li><strong>排序</strong>：同一組裡，離出場線近的在前。</li>
            </ul>
          </section>

          <section v-for="g in groups" :key="g.id" class="sg-group" :class="`v-${g.id}`" :aria-labelledby="`sg-g-${g.id}`">
            <component :is="g.id === 'skip' ? 'details' : 'div'" :open="g.id === 'skip' ? false : undefined">
              <component :is="g.id === 'skip' ? 'summary' : 'div'" class="sg-group-head">
                <h3 :id="`sg-g-${g.id}`"><span class="sg-verdict">{{ g.label }}</span> {{ g.picks.length }} 檔</h3>
                <p class="sg-group-rule"><span v-html="richText(g.level.rule)"></span><br>過去 <strong>{{ g.level.n.toLocaleString('en-US') }}</strong> 次・出場平均 <strong :class="tone(g.level.exitAvg)">{{ fmtPct(g.level.exitAvg, 1) }}</strong>・賺的比例 <strong>{{ g.level.winRate }}%</strong></p>
              </component>
              <p v-if="!g.picks.length" class="sg-note">今天沒有。</p>
              <div v-else class="sg-cards">
              <article v-for="p in g.picks" :key="p.code" class="sg-card" :class="[`v-${g.id}`, `risk-${exitRisk(p).level}`]">
                <header class="sg-card-head">
                  <span class="sg-verdict">{{ verdictOf(p, V).label }}</span>
                  <span class="sg-tier">{{ bestCondition(p, cmap)?.mark }} {{ bestCondition(p, cmap)?.name }}</span>
                  <a v-if="p.onNextday" class="sg-nd" :href="`/nextday.html#nd-card-${p.code}`">也在隔日沖清單 →</a>
                  <span v-for="f in marketFlags(p, day.date)" :key="f.kind" class="sg-flag" :class="`is-${f.kind}`" :title="f.text">{{ f.label }}</span>
                </header>
                <div class="sg-card-main">
                  <h4><a class="sg-name" :href="buildStockViewUrl(p.code)" :aria-label="`${p.code} ${p.name}，開 K 線圖`"><span class="sg-code">{{ p.code }}</span> {{ p.name }}<span class="sg-name-icon" aria-hidden="true">↗</span></a></h4>
                  <p class="sg-quote"><span class="sg-num sg-big">{{ fmtPrice(p.close) }}</span> <span class="sg-num" :class="tone(p.changePct)">{{ fmtPct(p.changePct) }}</span></p>
                </div>
                <p class="sg-why"><span class="sg-why-k">為什麼</span>{{ verdictOf(p, V).reason }}</p>
                <p class="sg-headline">{{ headline(p, cfg.inst.days) }}</p>
                <p v-if="p.disposal" class="sg-flag-note">⚠ {{ marketFlags(p, day.date)[0].text }}</p>
                <p class="sg-risk-line"><strong>{{ exitRisk(p).label }}</strong><a class="sg-help" href="#sg-exit-help" aria-label="出場線是什麼">?</a>　{{ exitRisk(p).text }}</p>
              </article>
              </div>
            </component>
          </section>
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
        <dt>次數</dt><dd>出現幾次訊號（同一檔同一條件 <strong>10 天內只算一次</strong>）。</dd>
        <dt>20 天內曾漲 20%</dt><dd>20 天內<strong>最高曾漲 20% 以上</strong>的比例，也就是<strong>「飆股」的定義</strong>。</dd>
        <dt>20 天平均漲幅</dt><dd><strong>一直抱 20 天</strong>的平均漲跌（沒扣成本）。</dd>
        <dt>20 天內平均最大回檔</dt><dd>20 天裡<strong>最多曾跌多少</strong>的平均，<strong>越負越驚險</strong>。</dd>
        <dt>照規則出場平均</dt><dd><strong>照出場線賣</strong>，每次平均賺賠（已扣成本）。<strong>最重要的一欄</strong>。</dd>
        <dt>出場賺的比例</dt><dd>照出場線賣，<strong>有賺錢</strong>的次數占多少。</dd>
        <dt>對照</dt><dd><strong>隨便買</strong>的成績，用來比較條件有沒有用。</dd>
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
  STATUS, badgesOf, bestCondition, conditionMap, exitRisk, filterBy, fmtPct, fmtPrice, headline, marketFlags, richText, verdictOf, pickDate, tone, trackReturnText,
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
const V = cfg.verdicts;
const baseline = bt.rows.find((r) => r.id === 'baseline');
const riskRank = { low: 0, mid: 1, high: 2, unknown: 3 };
const groups = computed(() => V.levels.map((level) => ({
  id: level.id,
  label: level.label,
  level,
  picks: shownPicks.value
    .filter((p) => verdictOf(p, V).id === level.id)
    .sort((a, b) => riskRank[exitRisk(a).level] - riskRank[exitRisk(b).level] || (b.volRatio ?? 0) - (a.volRatio ?? 0)),
})));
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
