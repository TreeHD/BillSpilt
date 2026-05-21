<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { formatMoney, toMinor } from '@billspilt/shared';
import { api } from '@/lib/api';
import { useCurrentLedgerStore } from '@/stores/currentLedger';
import CurrencyInput from '@/components/CurrencyInput.vue';

const { t } = useI18n();
const route = useRoute();
const ledger = useCurrentLedgerStore();

type Settlement = {
  id: string;
  fromMember: string;
  toMember: string;
  amount: number;
  currency: string;
  amountInBook: number;
  note: string | null;
  settledAt: number;
};

const items = ref<Settlement[]>([]);
const showForm = ref(false);
const form = ref<{ from: string | null; to: string | null; amount: { amount: string; currency: string }; note: string }>({
  from: null,
  to: null,
  amount: { amount: '', currency: 'TWD' },
  note: '',
});
const error = ref<string | null>(null);

const ledgerId = computed(() => route.params.id as string);

async function load() {
  await ledger.load(ledgerId.value);
  form.value.amount.currency = ledger.snapshot?.ledger.bookCurrency ?? 'TWD';
  const res = await api.get<{ items: Settlement[] }>(`/api/ledgers/${ledgerId.value}/settlements`);
  items.value = res.items;
}

async function submit() {
  if (!form.value.from || !form.value.to || form.value.from === form.value.to) {
    error.value = '請選擇付款人與收款人（不可相同）';
    return;
  }
  const amt = Number(form.value.amount.amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    error.value = '請輸入金額';
    return;
  }
  error.value = null;
  await api.post(`/api/ledgers/${ledgerId.value}/settlements`, {
    fromMember: form.value.from,
    toMember: form.value.to,
    amount: toMinor(amt, form.value.amount.currency),
    currency: form.value.amount.currency,
    note: form.value.note.trim() || null,
  });
  form.value.from = null;
  form.value.to = null;
  form.value.amount.amount = '';
  form.value.note = '';
  showForm.value = false;
  await load();
}

async function remove(id: string) {
  if (!confirm('確定要刪除這筆結算？')) return;
  await api.del(`/api/ledgers/${ledgerId.value}/settlements/${id}`);
  await load();
}

onMounted(load);
</script>

<template>
  <section v-if="ledger.snapshot">
    <div class="mb-3 flex items-center justify-between">
      <h1 class="text-xl font-bold">{{ t('settle.title') }}</h1>
      <button class="btn-primary text-sm" @click="showForm = !showForm">+ {{ t('settle.add') }}</button>
    </div>

    <div v-if="showForm" class="card mb-4 space-y-3">
      <div class="grid grid-cols-2 gap-2">
        <select v-model="form.from" class="input">
          <option :value="null" disabled>付款人</option>
          <option v-for="m in ledger.snapshot.members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
        </select>
        <select v-model="form.to" class="input">
          <option :value="null" disabled>收款人</option>
          <option v-for="m in ledger.snapshot.members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
        </select>
      </div>
      <CurrencyInput v-model="form.amount" />
      <input v-model="form.note" class="input" placeholder="備註（可選）" />
      <p v-if="error" class="text-sm text-rose-500">{{ error }}</p>
      <div class="flex gap-2">
        <button class="btn-ghost flex-1" @click="showForm = false">{{ t('common.cancel') }}</button>
        <button class="btn-primary flex-1" @click="submit">{{ t('expense.save') }}</button>
      </div>
    </div>

    <ul class="space-y-2">
      <li v-for="s in items" :key="s.id" class="card flex items-center justify-between">
        <div class="text-sm">
          <div>
            {{ ledger.memberById.get(s.fromMember)?.displayName }}
            →
            {{ ledger.memberById.get(s.toMember)?.displayName }}
          </div>
          <div class="text-xs text-ink-muted">
            {{ new Date(s.settledAt).toLocaleDateString('zh-TW') }}
            <span v-if="s.note"> · {{ s.note }}</span>
          </div>
        </div>
        <div class="flex items-center gap-3">
          <span class="font-semibold">{{ formatMoney(s.amount, s.currency) }}</span>
          <button class="text-xs text-rose-500" @click="remove(s.id)">刪除</button>
        </div>
      </li>
    </ul>
    <p v-if="items.length === 0" class="card text-center text-ink-muted">{{ t('settle.empty') }}</p>
  </section>
</template>
