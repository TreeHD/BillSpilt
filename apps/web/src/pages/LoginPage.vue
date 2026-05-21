<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const { t } = useI18n();
const route = useRoute();
const auth = useAuthStore();

function login() {
  const next = (route.query.next as string | undefined) ?? '/';
  auth.startLineLogin(next);
}
</script>

<template>
  <section class="flex flex-col items-center pt-16 text-center">
    <div class="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-line text-3xl font-bold text-white">
      $
    </div>
    <h1 class="mb-2 text-2xl font-bold">{{ t('app.name') }}</h1>
    <p class="mb-8 max-w-xs text-ink-muted">{{ t('app.tagline') }}</p>
    <button class="btn-primary w-full max-w-xs" @click="login">
      {{ t('auth.login_with_line') }}
    </button>
  </section>
</template>
