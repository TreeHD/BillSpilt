<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { RATE_SOURCES, type RateSource, SUPPORTED_CURRENCIES } from '@billspilt/shared';
import { api } from '@/lib/api';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

type Rate = {
  id: string;
  source: RateSource;
  baseCurrency: string;
  quoteCurrency: string;
  rate: number;
  rateDate: string;
};

const { t } = useI18n();
const route = useRoute();
const ledger = useCurrentLedgerStore();
const rates = ref<Rate[]>([]);
const recomputing = ref(false);

const form = ref({
  base: 'JPY',
  rate: '',
  date: new Date().toISOString().slice(0, 10),
});
const ledgerId = computed(() => route.params.id as string);
const bookCurrency = computed(() => ledger.snapshot?.ledger.bookCurrency ?? 'TWD');

async function load() {
  await ledger.load(ledgerId.value);
  const res = await api.get<{ items: Rate[] }>(`/api/ledgers/${ledgerId.value}/rates`);
  rates.value = res.items;
}

async function setSource(source: RateSource) {
  await api.patch(`/api/ledgers/${ledgerId.value}`, { rateSource: source });
  await ledger.load(ledgerId.value);
}

async function addRate() {
  const r = Number(form.value.rate);
  if (!Number.isFinite(r) || r <= 0) return;
  await api.post(`/api/ledgers/${ledgerId.value}/rates`, {
    baseCurrency: form.value.base,
    quoteCurrency: bookCurrency.value,
    rate: r,
    rateDate: form.value.date,
  });
  form.value.rate = '';
  await load();
}

async function recompute() {
  if (!confirm('重算將更新所有花費的書本幣金額，確定？')) return;
  recomputing.value = true;
  try {
    await api.post(`/api/ledgers/${ledgerId.value}/recompute-rates`);
    await load();
  } finally {
    recomputing.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section v-if="ledger.snapshot">
    <h1 class="mb-3 text-xl font-bold">{{ t('rates.title') }}</h1>

    <div class="card mb-4 space-y-2">
      <div class="text-sm font-medium">{{ t('ledger.rate_source') }}</div>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="src in RATE_SOURCES"
          :key="src"
          class="rounded-full px-3 py-1 text-sm"
          :class="ledger.snapshot.ledger.rateSource === src ? 'bg-line text-white' : 'bg-gray-100 text-ink-muted'"
          @click="setSource(src)"
        >
          {{ t(`rate_source.${src}`) }}
        </button>
      </div>
      <p class="text-xs text-ink-muted">{{ t('rates.source_hint') }}</p>
    </div>

    <h2 class="mb-2 mt-4 text-sm font-medium text-ink-muted">{{ t('rates.add_manual') }}</h2>
    <div class="card mb-4 space-y-2">
      <div class="grid grid-cols-3 gap-2">
        <select v-model="form.base" class="input">
          <option v-for="c in SUPPORTED_CURRENCIES" :key="c" :value="c">{{ c }}</option>
        </select>
        <input v-model="form.rate" class="input text-right" inputmode="decimal" placeholder="1 = ?" />
        <input v-model="form.date" class="input" type="date" />
      </div>
      <p class="text-xs text-ink-muted">1 {{ form.base }} = ? {{ bookCurrency }}（指定日期）</p>
      <button class="btn-primary w-full" @click="addRate">{{ t('rates.save_rate') }}</button>
    </div>

    <h2 class="mb-2 text-sm font-medium text-ink-muted">{{ t('rates.history') }}</h2>
    <ul class="space-y-2">
      <li v-for="r in rates" :key="r.id" class="card flex items-center justify-between text-sm">
        <span>{{ r.rateDate }} · 1 {{ r.baseCurrency }} = {{ r.rate }} {{ r.quoteCurrency }}</span>
        <span class="text-xs text-ink-faint">{{ r.source }}</span>
      </li>
    </ul>

    <button class="btn-ghost mt-4 w-full" :disabled="recomputing" @click="recompute">
      {{ recomputing ? t('common.loading') : t('rates.recompute') }}
    </button>
  </section>
</template>
