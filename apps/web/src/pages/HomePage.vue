<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { RouterLink } from 'vue-router';
import { api } from '@/lib/api';

const { t } = useI18n();
const items = ref<
  Array<{ id: string; name: string; bookCurrency: string; updatedAt: number }>
>([]);
const loading = ref(true);
const showCreate = ref(false);

const draft = ref({ name: '', bookCurrency: 'TWD' });

async function load() {
  loading.value = true;
  try {
    const res = await api.get<{ items: typeof items.value }>('/api/ledgers');
    items.value = res.items;
  } finally {
    loading.value = false;
  }
}

async function create() {
  if (!draft.value.name.trim()) return;
  await api.post('/api/ledgers', {
    name: draft.value.name.trim(),
    bookCurrency: draft.value.bookCurrency,
    rateSource: 'ecb',
  });
  draft.value.name = '';
  showCreate.value = false;
  await load();
}

onMounted(load);
</script>

<template>
  <section>
    <div class="mb-3 flex items-center justify-between">
      <h1 class="text-xl font-bold">{{ t('home.my_ledgers') }}</h1>
      <button class="btn-primary" @click="showCreate = !showCreate">
        {{ t('home.create_ledger') }}
      </button>
    </div>

    <div v-if="showCreate" class="card mb-4 space-y-3">
      <input v-model="draft.name" class="input" placeholder="例如：京都 5 天 4 夜" />
      <select v-model="draft.bookCurrency" class="input">
        <option>TWD</option>
        <option>JPY</option>
        <option>USD</option>
        <option>KRW</option>
        <option>EUR</option>
      </select>
      <div class="flex gap-2">
        <button class="btn-ghost flex-1" @click="showCreate = false">{{ t('common.cancel') }}</button>
        <button class="btn-primary flex-1" @click="create">{{ t('expense.save') }}</button>
      </div>
    </div>

    <div v-if="loading" class="text-ink-muted">{{ t('common.loading') }}</div>
    <ul v-else-if="items.length" class="space-y-2">
      <li v-for="l in items" :key="l.id">
        <RouterLink
          :to="{ name: 'ledger', params: { id: l.id } }"
          class="card flex items-center justify-between hover:bg-gray-50"
        >
          <div>
            <div class="font-medium">{{ l.name }}</div>
            <div class="text-xs text-ink-muted">{{ l.bookCurrency }}</div>
          </div>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" class="text-ink-faint">
            <path d="m9 18 6-6-6-6" stroke-width="2" />
          </svg>
        </RouterLink>
      </li>
    </ul>
    <p v-else class="text-ink-muted">{{ t('home.empty') }}</p>
  </section>
</template>
