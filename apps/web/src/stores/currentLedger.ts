import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import type { LedgerSnapshot } from '@billspilt/shared';
import { api } from '@/lib/api';

export const useCurrentLedgerStore = defineStore('currentLedger', () => {
  const snapshot = ref<LedgerSnapshot | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);

  const memberById = computed(() => {
    const m = new Map<string, LedgerSnapshot['members'][number]>();
    for (const member of snapshot.value?.members ?? []) m.set(member.id, member);
    return m;
  });

  async function load(id: string) {
    loading.value = true;
    error.value = null;
    try {
      snapshot.value = await api.get<LedgerSnapshot>(`/api/ledgers/${id}`);
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      loading.value = false;
    }
  }

  function clear() {
    snapshot.value = null;
  }

  return { snapshot, loading, error, memberById, load, clear };
});
