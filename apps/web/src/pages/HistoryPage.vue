<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { api } from '@/lib/api';
import { useCurrentLedgerStore } from '@/stores/currentLedger';

type AuditRow = {
  id: string;
  actorChannel: 'web' | 'liff' | 'bot' | 'system';
  entityType: string;
  entityId: string;
  action: 'create' | 'update' | 'delete' | 'restore';
  ledgerVersion: number;
  createdAt: number;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
};

const { t } = useI18n();
const route = useRoute();
const ledger = useCurrentLedgerStore();
const items = ref<AuditRow[]>([]);
const nextCursor = ref<string | null>(null);
const loading = ref(false);

const ledgerId = computed(() => route.params.id as string);

async function load(append = false) {
  loading.value = true;
  try {
    const res = await api.get<{ items: AuditRow[]; nextCursor: string | null }>(
      `/api/ledgers/${ledgerId.value}/history`,
      { query: { cursor: append && nextCursor.value ? nextCursor.value : undefined } },
    );
    items.value = append ? [...items.value, ...res.items] : res.items;
    nextCursor.value = res.nextCursor;
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  await ledger.load(ledgerId.value);
  await load(false);
});

function describe(row: AuditRow): string {
  const actionLabel = {
    create: '新增',
    update: '更新',
    delete: '刪除',
    restore: '還原',
  }[row.action];
  const entityLabel = {
    expense: '花費',
    settlement: '結算',
    member: '成員',
    ledger: '帳本',
    rate: '匯率',
    currency: '幣別',
  }[row.entityType] ?? row.entityType;
  return `${actionLabel}${entityLabel}`;
}

function channelLabel(c: string): string {
  return { web: '網頁', liff: 'LIFF', bot: 'LINE Bot', system: '系統' }[c] ?? c;
}
</script>

<template>
  <section v-if="ledger.snapshot">
    <h1 class="mb-3 text-xl font-bold">{{ t('history.title') }}</h1>
    <ul class="space-y-2">
      <li v-for="row in items" :key="row.id" class="card">
        <div class="flex items-center justify-between text-sm">
          <span class="font-medium">{{ describe(row) }}</span>
          <span class="text-xs text-ink-faint">v{{ row.ledgerVersion }}</span>
        </div>
        <div class="mt-1 flex items-center justify-between text-xs text-ink-muted">
          <span>{{ channelLabel(row.actorChannel) }}</span>
          <time>{{ new Date(row.createdAt).toLocaleString('zh-TW') }}</time>
        </div>
      </li>
    </ul>
    <button v-if="nextCursor" class="btn-ghost mt-4 w-full" :disabled="loading" @click="load(true)">
      {{ loading ? t('common.loading') : t('history.load_more') }}
    </button>
    <p v-if="!loading && items.length === 0" class="card text-center text-ink-muted">
      {{ t('history.empty') }}
    </p>
  </section>
</template>
