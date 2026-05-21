import { onMounted, onUnmounted } from 'vue';
import { useCurrentLedgerStore } from '@/stores/currentLedger';
import { useExpensesStore } from '@/stores/expenses';
import { LedgerSocket } from '@/lib/ws';

/**
 * Subscribe a route to a single ledger.
 *
 *   - Loads snapshot + first page of expenses on mount.
 *   - Opens a LedgerSocket and refreshes when an event arrives whose version
 *     is ahead of what we have. We refetch the snapshot rather than
 *     diff-applying the event payload — simpler, and the snapshot endpoint is
 *     a single round-trip.
 *   - Falls back to refetch-on-visibilitychange if the socket can't connect.
 */
export function useLedger(ledgerId: () => string) {
  const ledger = useCurrentLedgerStore();
  const expenses = useExpensesStore();
  let socket: LedgerSocket | null = null;

  async function refresh() {
    const id = ledgerId();
    await Promise.all([ledger.load(id), expenses.load(id)]);
  }

  function onVisibility() {
    if (document.visibilityState === 'visible') void refresh();
  }

  onMounted(async () => {
    await refresh();
    document.addEventListener('visibilitychange', onVisibility);

    socket = new LedgerSocket(
      ledgerId(),
      (event) => {
        const current = ledger.snapshot?.ledger.version ?? 0;
        if (event.ledgerVersion > current) void refresh();
      },
      () => {
        // On reconnect, just refetch — DO holds no history, snapshot is truth.
        void refresh();
      },
    );
    socket.connect();
  });

  onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    socket?.close();
  });

  return { refresh };
}
