<script setup lang="ts">
import { ref } from 'vue';
import { api } from '@/lib/api';

const props = defineProps<{ ledgerId: string }>();
const emit = defineEmits<{ (e: 'parsed', uploadId: string, proposal: ReceiptProposal): void }>();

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

const fileInput = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const error = ref<string | null>(null);

function trigger() {
  fileInput.value?.click();
}

async function onFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0];
  if (!file) return;
  uploading.value = true;
  error.value = null;
  try {
    const presign = await api.post<{ uploadId: string; uploadUrl: string }>('/api/receipts/presign', {
      contentType: file.type,
      byteSize: file.size,
      ledgerId: props.ledgerId,
    });
    await fetch(presign.uploadUrl, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': file.type },
      body: file,
    });
    const parsed = await api.post<{ uploadId: string; proposal: ReceiptProposal }>(
      `/api/receipts/${presign.uploadId}/parse`,
    );
    emit('parsed', parsed.uploadId, parsed.proposal);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    uploading.value = false;
    if (fileInput.value) fileInput.value.value = '';
  }
}
</script>

<template>
  <div>
    <button type="button" class="btn-ghost w-full" :disabled="uploading" @click="trigger">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="mr-1">
        <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
        <circle cx="12" cy="13" r="3" />
      </svg>
      {{ uploading ? '解析中…' : '從收據圖片新增' }}
    </button>
    <input
      ref="fileInput"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/heic"
      class="hidden"
      @change="onFile"
    />
    <p v-if="error" class="mt-2 text-sm text-rose-500">{{ error }}</p>
  </div>
</template>
