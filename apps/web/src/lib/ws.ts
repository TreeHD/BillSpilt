/**
 * Per-ledger WebSocket client. Subscribes to LedgerRoom DO events and forwards
 * them to a callback. Uses monotonic `ledgerVersion` for resume — on reconnect
 * the caller refetches the snapshot then resumes WS forward.
 */

export type LedgerEvent = {
  ledgerVersion: number;
  type: string;
  data: unknown;
};

export class LedgerSocket {
  private ws: WebSocket | null = null;
  private retryDelay = 1000;
  private closed = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private ledgerId: string,
    private onEvent: (event: LedgerEvent) => void,
    private onReconnect: () => void,
  ) {}

  connect() {
    if (this.closed) return;
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${location.host}/api/ledgers/${this.ledgerId}/ws`;
    try {
      this.ws = new WebSocket(url);
    } catch (err) {
      console.warn('ws connect failed', err);
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.retryDelay = 1000;
    };
    this.ws.onmessage = (msg) => {
      try {
        const ev = JSON.parse(typeof msg.data === 'string' ? msg.data : '') as LedgerEvent;
        this.onEvent(ev);
      } catch (err) {
        console.warn('bad ws payload', err);
      }
    };
    this.ws.onclose = () => {
      this.ws = null;
      if (!this.closed) {
        this.onReconnect();
        this.scheduleReconnect();
      }
    };
    this.ws.onerror = () => this.ws?.close();
  }

  close() {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
  }

  private scheduleReconnect() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.connect(), this.retryDelay);
    this.retryDelay = Math.min(this.retryDelay * 2, 30_000);
  }
}
