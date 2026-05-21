/**
 * One Durable Object instance per ledger. Holds the live WebSocket connections
 * for that ledger and fans events out to all connected clients.
 *
 * MVP defers WebSocket usage to V1; this class still receives `notify` calls
 * from the audit pipeline so the wiring is in place — the fan-out path is a
 * no-op until the WS upgrade route is added.
 */
export class LedgerRoom {
  private state: DurableObjectState;
  private connected = new Set<WebSocket>();

  constructor(state: DurableObjectState, _env: unknown) {
    this.state = state;
    // Re-attach hibernated sockets on cold start.
    for (const ws of this.state.getWebSockets()) this.connected.add(ws);
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === '/notify' && req.method === 'POST') {
      const body = await req.text();
      this.broadcast(body);
      return new Response('ok');
    }

    if (url.pathname === '/ws') {
      const upgrade = req.headers.get('upgrade');
      if (upgrade !== 'websocket') return new Response('expected websocket', { status: 426 });
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.state.acceptWebSocket(server);
      this.connected.add(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('not found', { status: 404 });
  }

  webSocketMessage(_ws: WebSocket, _msg: ArrayBuffer | string): void {
    // V1 will handle resume / presence here.
  }

  webSocketClose(ws: WebSocket): void {
    this.connected.delete(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.connected.delete(ws);
  }

  private broadcast(payload: string): void {
    for (const ws of this.connected) {
      try {
        ws.send(payload);
      } catch {
        this.connected.delete(ws);
      }
    }
  }
}
