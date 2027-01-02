import type {
  ClientMessage,
  ServerMessage,
} from '../../shared/protocol/messages.js';
import { parseServerMessage } from '../../shared/protocol/messages.js';
import { LocalMatchTransport } from './LocalMatchTransport.js';

export interface WsClientHandlers {
  onStatus: (connected: boolean, pingMs: number | null) => void;
  onMessage: (msg: ServerMessage) => void;
}

const PROD_WS_URL = 'wss://honeyclush.truncgil.com/ws';

function resolveWsUrl(): string {
  const { protocol, hostname, host } = window.location;
  const isLocalHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  const isOwnDomain = hostname.endsWith('honeyclush.truncgil.com');
  const isAppShell =
    protocol === 'capacitor:' ||
    protocol === 'tauri:' ||
    protocol === 'file:' ||
    hostname === 'tauri.localhost' ||
    (hostname === 'localhost' && protocol === 'https:');

  if (isAppShell || (!isLocalHost && !isOwnDomain)) {
    return PROD_WS_URL;
  }
  const wsProto = protocol === 'https:' ? 'wss:' : 'ws:';
  return `${wsProto}//${host}/ws`;
}

export class WsGameClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastPingMs: number | null = null;
  private disposed = false;
  private readonly localFallback: LocalMatchTransport;

  constructor(private readonly handlers: WsClientHandlers) {
    this.localFallback = new LocalMatchTransport((msg) => this.handlers.onMessage(msg));
  }

  connect(): void {
    if (this.disposed) return;
    const url = resolveWsUrl();

    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.handlers.onStatus(false, null);
      return;
    }
    this.socket = ws;

    ws.addEventListener('open', () => {
      this.handlers.onStatus(true, this.lastPingMs);
      this.startPingLoop();
    });

    ws.addEventListener('message', (evt) => {
      if (typeof evt.data !== 'string') return;
      const msg = parseServerMessage(evt.data);
      if (!msg) return;
      if (msg.type === 'pong') {
        this.lastPingMs = Math.max(1, Math.round(performance.now() - msg.ts));
        this.handlers.onStatus(true, this.lastPingMs);
        return;
      }
      this.handlers.onMessage(msg);
    });

    ws.addEventListener('close', () => {
      this.stopPingLoop();
      this.handlers.onStatus(false, null);
      if (!this.disposed) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2400);
      }
    });

    ws.addEventListener('error', () => {
      ws.close();
    });
  }

  send(msg: ClientMessage): void {
    if (this.localFallback.isActive()) {
      this.localFallback.handleMessage(msg);
      return;
    }
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
      return;
    }
    // Offline fallback: seamlessly play Single Player vs Bot locally in the browser!
    if (msg.type === 'start_bot_match') {
      this.localFallback.handleMessage(msg);
    } else if (msg.type === 'join_queue' || msg.type === 'create_room' || msg.type === 'join_room') {
      this.handlers.onMessage({
        type: 'error',
        message: 'Offline mode: please use Single Player vs Bot or reconnect to the internet.',
      });
    }
  }

  isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  dispose(): void {
    this.disposed = true;
    this.localFallback.stop();
    this.stopPingLoop();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => this.send({ type: 'ping', ts: performance.now() });
    sendPing();
    this.pingTimer = window.setInterval(sendPing, 3000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
