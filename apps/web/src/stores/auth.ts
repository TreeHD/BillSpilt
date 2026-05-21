import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { MeResponse } from '@billspilt/shared';
import { api, ApiError } from '@/lib/api';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<MeResponse['user'] | null>(null);
  const identities = ref<MeResponse['identities']>([]);
  const loading = ref(false);

  async function fetchMe() {
    loading.value = true;
    try {
      const me = await api.get<MeResponse>('/api/auth/line/me');
      user.value = me.user;
      identities.value = me.identities;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        user.value = null;
        identities.value = [];
      } else {
        throw err;
      }
    } finally {
      loading.value = false;
    }
  }

  function startLineLogin(next?: string) {
    const url = new URL('/api/auth/line/start', location.origin);
    if (next) url.searchParams.set('next', next);
    location.href = url.toString();
  }

  async function logout() {
    await api.post('/api/auth/line/logout');
    user.value = null;
    identities.value = [];
  }

  return { user, identities, loading, fetchMe, startLineLogin, logout };
});
