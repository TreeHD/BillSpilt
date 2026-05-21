import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', component: () => import('@/pages/HomePage.vue'), meta: { requiresAuth: true } },
  { path: '/login', name: 'login', component: () => import('@/pages/LoginPage.vue') },
  { path: '/liff/entry', name: 'liff-entry', component: () => import('@/pages/LiffEntryPage.vue') },
  {
    path: '/ledgers/:id',
    name: 'ledger',
    component: () => import('@/pages/LedgerDetailPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/ledgers/:id/expenses/new',
    name: 'expense-new',
    component: () => import('@/pages/ExpenseNewPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/ledgers/:id/graph',
    name: 'ledger-graph',
    component: () => import('@/pages/DebtGraphPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/ledgers/:id/settlements',
    name: 'ledger-settlements',
    component: () => import('@/pages/SettlementsPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/ledgers/:id/rates',
    name: 'ledger-rates',
    component: () => import('@/pages/RatesPage.vue'),
    meta: { requiresAuth: true },
  },
  {
    path: '/ledgers/:id/history',
    name: 'ledger-history',
    component: () => import('@/pages/HistoryPage.vue'),
    meta: { requiresAuth: true },
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach(async (to) => {
  if (!to.meta.requiresAuth) return true;
  const auth = useAuthStore();
  if (!auth.user) await auth.fetchMe();
  if (!auth.user) {
    return { name: 'login', query: { next: to.fullPath } };
  }
  return true;
});
