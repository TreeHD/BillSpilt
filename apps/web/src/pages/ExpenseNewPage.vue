<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { toMinor, type SplitMethod } from '@billspilt/shared';
import { useCurrentLedgerStore } from '@/stores/currentLedger';
import { useExpensesStore } from '@/stores/expenses';
import CurrencyInput from '@/components/CurrencyInput.vue';
import MemberPicker from '@/components/MemberPicker.vue';
import SplitEditor from '@/components/SplitEditor.vue';
import ReceiptUploader from '@/components/ReceiptUploader.vue';
import ReceiptConfirmDialog from '@/components/ReceiptConfirmDialog.vue';

type ReceiptProposal = {
  merchant: string | null;
  total: number;
  currency: string;
  date: string | null;
  tax: number | null;
  tip: number | null;
  line_items: Array<{ name: string; qty: number | null; unit_price: number | null; total: number }>;
  confidence: number;
  notes: string | null;
};

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const ledger = useCurrentLedgerStore();
const expenses = useExpensesStore();

const ledgerId = computed(() => route.params.id as string);
const amountInput = ref<{ amount: string; currency: string }>({ amount: '', currency: 'TWD' });
const paidBy = ref<string | null>(null);
const note = ref('');
const splitMethod = ref<SplitMethod>('equal');
const shares = ref<Array<{ memberId: string; amount?: number; weight?: number }>>([]);
const submitting = ref(false);
const error = ref<string | null>(null);

const proposal = ref<ReceiptProposal | null>(null);
const proposalUploadId = ref<string | null>(null);

const amountInBookMinor = computed(() => {
  const amount = Number(amountInput.value.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  // Approximation for split editor; backend recomputes with FX.
  return toMinor(amount, amountInput.value.currency);
});

onMounted(async () => {
  await ledger.load(ledgerId.value);
  amountInput.value.currency = ledger.snapshot?.ledger.bookCurrency ?? 'TWD';
  paidBy.value = ledger.snapshot?.members[0]?.id ?? null;
  shares.value = (ledger.snapshot?.members ?? []).map((m) => ({ memberId: m.id }));
});

function onParsed(uploadId: string, p: ReceiptProposal) {
  proposalUploadId.value = uploadId;
  proposal.value = p;
}
function applyProposal(v: { amount: string; currency: string; note: string | null }) {
  amountInput.value = { amount: v.amount, currency: v.currency };
  note.value = v.note ?? '';
  proposal.value = null;
}
function cancelProposal() {
  proposal.value = null;
  proposalUploadId.value = null;
}

async function submit() {
  if (!paidBy.value) return;
  const amount = Number(amountInput.value.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    error.value = '請輸入金額';
    return;
  }
  submitting.value = true;
  error.value = null;
  try {
    await expenses.create(ledgerId.value, {
      paidBy: paidBy.value,
      amount: toMinor(amount, amountInput.value.currency),
      currency: amountInput.value.currency,
      note: note.value.trim() || null,
      splitMethod: splitMethod.value,
      shares: shares.value,
      ...(proposalUploadId.value ? { receiptUploadId: proposalUploadId.value } : {}),
    });
    router.replace({ name: 'ledger', params: { id: ledgerId.value } });
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <section v-if="ledger.snapshot" class="space-y-5">
    <h1 class="text-xl font-bold">{{ t('ledger.add_expense') }}</h1>

    <ReceiptUploader v-if="!proposal" :ledger-id="ledgerId" @parsed="onParsed" />
    <ReceiptConfirmDialog :proposal="proposal" @confirm="applyProposal" @cancel="cancelProposal" />

    <div class="space-y-1">
      <label class="text-sm font-medium text-ink-muted">{{ t('expense.amount') }}</label>
      <CurrencyInput v-model="amountInput" />
    </div>

    <div class="space-y-2">
      <label class="text-sm font-medium text-ink-muted">{{ t('expense.paid_by') }}</label>
      <MemberPicker v-model="paidBy" />
    </div>

    <div class="space-y-2">
      <label class="text-sm font-medium text-ink-muted">{{ t('expense.split_method') }}</label>
      <SplitEditor
        v-model:split-method="splitMethod"
        v-model:shares="shares"
        :amount-in-book-minor="amountInBookMinor"
      />
    </div>

    <div class="space-y-1">
      <label class="text-sm font-medium text-ink-muted">{{ t('expense.note') }}</label>
      <input v-model="note" class="input" placeholder="例如：晚餐拉麵" />
    </div>

    <p v-if="error" class="text-sm text-rose-500">{{ error }}</p>

    <button class="btn-primary w-full" :disabled="submitting" @click="submit">
      {{ submitting ? t('common.loading') : t('expense.save') }}
    </button>
  </section>
  <p v-else class="text-ink-muted">{{ t('common.loading') }}</p>
</template>
