<script setup lang="ts">
import { onMounted } from 'vue';
import AppHeader from './components/AppHeader.vue';
import { useAuthStore } from './stores/auth';

const auth = useAuthStore();
onMounted(() => {
  void auth.fetchMe();
});
</script>

<template>
  <div class="mx-auto flex min-h-screen max-w-2xl flex-col">
    <AppHeader />
    <main class="flex-1 px-4 py-4 pb-24">
      <RouterView />
    </main>
  </div>
</template>
