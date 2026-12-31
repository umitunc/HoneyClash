import type {
  ClientMessage,
  ServerMessage,
} from '../../shared/protocol/messages.js';
import { parseServerMessage } from '../../shared/protocol/messages.js';

export interface WsClientHandlers {
  onStatus: (connected: boolean, pingMs: number | null) => void;
  onMessage: (msg: ServerMessage) => void;
}

export class WsGameClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private lastPingMs: number | null = null;
  private disposed = false;

  constructor(private readonly handlers: WsClientHandlers) {}

  connect(): void {
    if (this.disposed) return;
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${location.host}/ws`;

    const ws = new WebSocket(url);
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
        this.reconnectTimer = window.setTimeout(() => this.connect(), 1800);
      }
    });

    ws.addEventListener('error', () => {
      ws.close();
    });
  }

  send(msg: ClientMessage): void {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(msg));
    }
  }

  isConnected(): boolean {
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  dispose(): void {
    this.disposed = true;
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
