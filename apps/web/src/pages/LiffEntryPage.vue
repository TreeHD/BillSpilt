<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ensureLiffInit, getLiffIdToken } from '@/lib/liff';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const error = ref<string | null>(null);

onMounted(async () => {
  try {
    await ensureLiffInit();
    const idToken = await getLiffIdToken();
    if (!idToken) return; // liff.login() will redirect
    await api.post('/api/auth/line/liff/exchange', { idToken });
    await auth.fetchMe();
    const next = (route.query.next as string | undefined) ?? '/';
    router.replace(next);
  } catch (e) {
    error.value = (e as Error).message;
  }
});
</script>

<template>
  <section class="flex flex-col items-center pt-16 text-center">
    <p v-if="error" class="text-rose-500">{{ error }}</p>
    <p v-else class="text-ink-muted">{{ $t('auth.logging_in') }}</p>
  </section>
</template>
