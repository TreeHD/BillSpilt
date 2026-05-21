<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t } = useI18n();

const showBack = computed(() => route.name !== 'home' && route.name !== 'login');
function back() {
  if (window.history.length > 1) router.back();
  else router.push({ name: 'home' });
}
</script>

<template>
  <header class="sticky top-0 z-10 flex items-center gap-3 border-b border-gray-100 bg-white/90 px-4 py-3 backdrop-blur">
    <button v-if="showBack" class="rounded-full p-1 text-ink-muted hover:bg-gray-100" aria-label="back" @click="back">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="m15 18-6-6 6-6" />
      </svg>
    </button>
    <RouterLink to="/" class="flex items-center gap-2 font-bold text-line">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10" /></svg>
      <span>{{ t('app.name') }}</span>
    </RouterLink>
    <span class="ml-auto text-sm text-ink-muted">
      <template v-if="auth.user">{{ auth.user.displayName }}</template>
    </span>
  </header>
</template>
