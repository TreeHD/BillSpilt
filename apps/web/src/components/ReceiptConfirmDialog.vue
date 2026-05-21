<script setup lang="ts">
import { ref, watch } from 'vue';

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

const props = defineProps<{ proposal: ReceiptProposal | null }>();
const emit = defineEmits<{
  (e: 'confirm', value: { amount: string; currency: string; note: string | null }): void;
  (e: 'cancel'): void;
}>();

const amount = ref('');
const currency = ref('TWD');
const note = ref('');

watch(
  () => props.proposal,
  (p) => {
    if (!p) return;
    amount.value = String(p.total);
    currency.value = p.currency;
    note.value = p.merchant ?? '';
  },
  { immediate: true },
);

function confirm() {
  emit('confirm', { amount: amount.value, currency: currency.value, note: note.value.trim() || null });
}
</script>

<template>
  <div v-if="proposal" class="card space-y-3 border border-line/30 bg-line/5">
    <div class="flex items-center justify-between text-sm">
      <span class="font-medium">AI 解析提案</span>
      <span class="text-xs text-ink-muted">信心 {{ Math.round(proposal.confidence * 100) }}%</span>
    </div>
    <div class="grid grid-cols-2 gap-2">
      <input v-model="amount" class="input" inputmode="decimal" placeholder="金額" />
      <input v-model="currency" class="input uppercase" maxlength="3" placeholder="幣別" />
    </div>
    <input v-model="note" class="input" placeholder="備註（商家名等）" />
    <ul v-if="proposal.line_items.length" class="text-xs text-ink-muted">
      <li v-for="(it, i) in proposal.line_items" :key="i" class="flex justify-between">
        <span>{{ it.name }}</span>
        <span>{{ it.total }}</span>
      </li>
    </ul>
    <div class="flex gap-2">
      <button class="btn-ghost flex-1" @click="emit('cancel')">取消</button>
      <button class="btn-primary flex-1" @click="confirm">使用此提案</button>
    </div>
  </div>
</template>
