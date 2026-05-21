import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { Expense, CreateExpenseRequest } from '@billspilt/shared';
import { api } from '@/lib/api';

export const useExpensesStore = defineStore('expenses', () => {
  const items = ref<Expense[]>([]);
  const nextCursor = ref<string | null>(null);
  const loading = ref(false);

  async function load(ledgerId: string, opts: { append?: boolean } = {}) {
    loading.value = true;
    try {
      const cursor = opts.append ? nextCursor.value : null;
      const res = await api.get<{ items: Expense[]; nextCursor: string | null }>(
        `/api/ledgers/${ledgerId}/expenses`,
        { query: { cursor: cursor ?? undefined } },
      );
      items.value = opts.append ? [...items.value, ...res.items] : res.items;
      nextCursor.value = res.nextCursor;
    } finally {
      loading.value = false;
    }
  }

  async function create(ledgerId: string, payload: CreateExpenseRequest) {
    const res = await api.post<{ id: string }>(`/api/ledgers/${ledgerId}/expenses`, payload);
    await load(ledgerId);
    return res;
  }

  async function remove(ledgerId: string, id: string) {
    await api.del(`/api/ledgers/${ledgerId}/expenses/${id}`);
    items.value = items.value.filter((e) => e.id !== id);
  }

  return { items, nextCursor, loading, load, create, remove };
});
