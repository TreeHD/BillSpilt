import { api } from '@/lib/api';

/** Re-export the typed client for convenience inside Vue setup blocks. */
export function useApi() {
  return api;
}
