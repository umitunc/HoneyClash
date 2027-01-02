import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { parseClientMessage } from '../shared/protocol/messages.js';
import { Matchmaker } from './application/Matchmaker.js';
import { MathRandom } from './infrastructure/SystemClock.js';
import { WsClientSession } from './infrastructure/WsClientSession.js';

const PORT = Number(process.env.PORT) || 8080;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

let appVersion = '1.0.0';
try {
  const pkgRaw = await fs.readFile(path.resolve(process.cwd(), 'package.json'), 'utf8');
  const pkg = JSON.parse(pkgRaw) as { version?: string };
  if (pkg.version) appVersion = pkg.version;
} catch {
  // fallback
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.hdr': 'application/octet-stream',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
};

const ROUTE_ALIASES: Record<string, string> = {
  '/': 'index.html',
  '/play': 'play.html',
  '/play/': 'play.html',
  '/privacy': 'privacy.html',
  '/privacy/': 'privacy.html',
  '/terms': 'terms.html',
  '/terms/': 'terms.html',
};

const matchmaker = new Matchmaker(new MathRandom());
let nextPlayerSeq = 1;

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/health') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(
      JSON.stringify({
        ok: true,
        version: appVersion,
        queue: matchmaker.getQueueSize(),
        rooms: matchmaker.getActiveRoomCount(),
      }),
    );
    return;
  }

  const alias = ROUTE_ALIASES[urlPath];
  const safePath = alias ?? path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
  const candidate = path.join(DIST_DIR, safePath);
  const target = candidate.startsWith(DIST_DIR) ? candidate : path.join(DIST_DIR, 'index.html');

  try {
    const stat = await fs.stat(target);
    const filePath = stat.isDirectory() ? path.join(target, 'index.html') : target;
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const headers: Record<string, string> = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    };
    if (ext === '.webmanifest' || ext === '.glb') {
      headers['Access-Control-Allow-Origin'] = '*';
    }
    res.writeHead(200, headers);
    res.end(content);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found. Build client first with: npm run build');
  }
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (socket) => {
  const playerId = `p-${nextPlayerSeq++}`;
  const session = new WsClientSession(playerId, socket);
  session.sendMessage({ type: 'welcome', playerId });

  socket.on('message', (raw) => {
    const msg = parseClientMessage(raw.toString());
    if (!msg) return;

    switch (msg.type) {
      case 'join_queue':
        matchmaker.joinQueue(session, msg.name, msg.durationSec, msg.preferredSide);
        break;
      case 'create_room':
        matchmaker.createPrivateRoom(session, msg.name, msg.durationSec, msg.preferredSide);
        break;
      case 'join_room':
        matchmaker.joinPrivateRoom(session, msg.name, msg.code);
        break;
      case 'start_bot_match':
        matchmaker.startBotMatch(
          session,
          msg.name,
          msg.durationSec,
          msg.difficulty,
          msg.preferredSide,
        );
        break;
      case 'cancel_queue':
        matchmaker.cancelWaiting(playerId);
        break;
      case 'player_input':
        session.setInput(msg.input);
        break;
      case 'ping':
        session.sendMessage({ type: 'pong', ts: msg.ts });
        break;
    }
  });

  socket.on('close', () => {
    matchmaker.handleDisconnect(playerId);
  });
});

server.listen(PORT, () => {
  console.log(`HoneyClash Online server listening on http://localhost:${PORT} (WS: /ws)`);
});
