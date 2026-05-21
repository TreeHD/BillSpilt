<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { formatMoney } from '@billspilt/shared';
import { api } from '@/lib/api';
import { useCurrentLedgerStore } from '@/stores/currentLedger';
import DebtGraph from '@/components/DebtGraph.vue';

const { t } = useI18n();
const route = useRoute();
const ledger = useCurrentLedgerStore();

type DebtEdge = { fromMember: string; toMember: string; amountInBookMinor: number };
type GraphResponse = { ledgerVersion: number; raw: DebtEdge[]; simplified: DebtEdge[] };

const data = ref<GraphResponse | null>(null);
const view = ref<'simplified' | 'raw'>('simplified');
const ledgerId = computed(() => route.params.id as string);

onMounted(async () => {
  await ledger.load(ledgerId.value);
  data.value = await api.get<GraphResponse>(`/api/ledgers/${ledgerId.value}/debt-graph`);
});

const edges = computed(() => (view.value === 'simplified' ? data.value?.simplified : data.value?.raw) ?? []);
const bookCurrency = computed(() => ledger.snapshot?.ledger.bookCurrency ?? '');
</script>

<template>
  <section v-if="data && ledger.snapshot">
    <div class="mb-3 flex items-center justify-between">
      <h1 class="text-xl font-bold">{{ t('graph.title') }}</h1>
      <div class="flex gap-1 text-sm">
        <button
          class="rounded-l-full px-3 py-1"
          :class="view === 'simplified' ? 'bg-line text-white' : 'bg-gray-100 text-ink-muted'"
          @click="view = 'simplified'"
        >
          {{ t('graph.simplified') }}
        </button>
        <button
          class="rounded-r-full px-3 py-1"
          :class="view === 'raw' ? 'bg-line text-white' : 'bg-gray-100 text-ink-muted'"
          @click="view = 'raw'"
        >
          {{ t('graph.raw') }}
        </button>
      </div>
    </div>

    <DebtGraph v-if="edges.length" :edges="edges" :book-currency="bookCurrency" />
    <p v-else class="card text-center text-ink-muted">{{ t('graph.balanced') }}</p>

    <ul class="mt-4 space-y-1 text-sm">
      <li v-for="(e, i) in edges" :key="i" class="card flex items-center justify-between">
        <span>
          {{ ledger.memberById.get(e.fromMember)?.displayName }}
          →
          {{ ledger.memberById.get(e.toMember)?.displayName }}
        </span>
        <span class="font-semibold">{{ formatMoney(e.amountInBookMinor, bookCurrency) }}</span>
      </li>
    </ul>
  </section>
  <p v-else class="text-ink-muted">{{ t('common.loading') }}</p>
</template>
