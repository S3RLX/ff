import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface PlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  moving: boolean;
  sprinting: boolean;
  flashlight: boolean;
  skinId: string;
  customSkin: string | null;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

interface RoomState {
  id: string;
  seed: number;
  players: Map<string, { state: PlayerState; ws: WebSocket }>;
  activatedBeacons: Set<string>;
  chatHistory: ChatMessage[];
}

const rooms = new Map<string, RoomState>();

function sanitizeRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'alpine-1';
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 24);
  return cleaned || 'alpine-1';
}

function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Explorer';
  const cleaned = raw.trim().replace(/[<>]/g, '').slice(0, 18);
  return cleaned || 'Explorer';
}

function sanitizeSkinId(raw: unknown): string {
  if (typeof raw !== 'string') return 'ranger';
  const cleaned = raw.trim().replace(/[^a-z0-9-_]/g, '').slice(0, 24);
  return cleaned || 'ranger';
}

function sanitizeCustomSkin(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length > 96000) return null;
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(raw)) return null;
  return raw;
}

function sanitizeNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function broadcastRoom(room: RoomState, payload: unknown, excludeId?: string): void {
  const msg = JSON.stringify(payload);
  for (const [pid, client] of room.players.entries()) {
    if (pid === excludeId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(msg);
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);

  // Health / room stats endpoint
  app.get('/api/health', (_req, res) => {
    let totalPlayers = 0;
    for (const r of rooms.values()) totalPlayers += r.players.size;
    res.json({ ok: true, rooms: rooms.size, players: totalPlayers });
  });

  // Authoritative Multiplayer WebSocket Server
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 131072, // 128 KB max message size
  });

  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID().slice(0, 12);
    let activeRoom: RoomState | null = null;
    let lastChatAt = 0;

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'join') {
        // Leave previous room if switching
        if (activeRoom && activeRoom.players.has(clientId)) {
          activeRoom.players.delete(clientId);
          broadcastRoom(activeRoom, { type: 'player:leave', id: clientId });
          if (activeRoom.players.size === 0) rooms.delete(activeRoom.id);
        }

        const roomId = sanitizeRoomId(msg.roomId);
        const requestedSeed = sanitizeNum(msg.seed, 48291, 1, 999999) | 0;

        let room = rooms.get(roomId);
        if (!room) {
          room = {
            id: roomId,
            seed: requestedSeed,
            players: new Map(),
            activatedBeacons: new Set(),
            chatHistory: [],
          };
          rooms.set(roomId, room);
        }

        const playerState: PlayerState = {
          id: clientId,
          name: sanitizeName(msg.name),
          x: sanitizeNum(msg.x, 0, -50000, 50000),
          y: sanitizeNum(msg.y, 6, -500, 2000),
          z: sanitizeNum(msg.z, 0, -50000, 50000),
          yaw: sanitizeNum(msg.yaw, 0, -100, 100),
          pitch: sanitizeNum(msg.pitch, 0, -2, 2),
          moving: Boolean(msg.moving),
          sprinting: Boolean(msg.sprinting),
          flashlight: Boolean(msg.flashlight),
          skinId: sanitizeSkinId(msg.skinId),
          customSkin: sanitizeCustomSkin(msg.customSkin),
        };

        room.players.set(clientId, { state: playerState, ws });
        activeRoom = room;

        // Send authoritative room state to new client
        const existingPlayers = Array.from(room.players.values())
          .filter((p) => p.state.id !== clientId)
          .map((p) => p.state);

        ws.send(
          JSON.stringify({
            type: 'room:init',
            selfId: clientId,
            roomId: room.id,
            seed: room.seed,
            players: existingPlayers,
            activatedBeacons: Array.from(room.activatedBeacons),
            chatHistory: room.chatHistory,
          }),
        );

        // Notify existing players
        broadcastRoom(room, { type: 'player:join', player: playerState }, clientId);
        return;
      }

      if (!activeRoom) return;
      const entry = activeRoom.players.get(clientId);
      if (!entry) return;

      if (type === 'move') {
        entry.state.x = sanitizeNum(msg.x, entry.state.x, -50000, 50000);
        entry.state.y = sanitizeNum(msg.y, entry.state.y, -500, 2000);
        entry.state.z = sanitizeNum(msg.z, entry.state.z, -50000, 50000);
        entry.state.yaw = sanitizeNum(msg.yaw, entry.state.yaw, -100, 100);
        entry.state.pitch = sanitizeNum(msg.pitch, entry.state.pitch, -2, 2);
        entry.state.moving = Boolean(msg.moving);
        entry.state.sprinting = Boolean(msg.sprinting);
        entry.state.flashlight = Boolean(msg.flashlight);

        broadcastRoom(
          activeRoom,
          {
            type: 'player:move',
            id: clientId,
            x: entry.state.x,
            y: entry.state.y,
            z: entry.state.z,
            yaw: entry.state.yaw,
            pitch: entry.state.pitch,
            moving: entry.state.moving,
            sprinting: entry.state.sprinting,
            flashlight: entry.state.flashlight,
          },
          clientId,
        );
      } else if (type === 'profile') {
        entry.state.name = sanitizeName(msg.name);
        entry.state.skinId = sanitizeSkinId(msg.skinId);
        entry.state.customSkin = sanitizeCustomSkin(msg.customSkin);
        broadcastRoom(activeRoom, { type: 'player:profile', player: entry.state }, clientId);
      } else if (type === 'beacon:activate') {
        if (typeof msg.beaconId === 'string' && msg.beaconId.length <= 32) {
          const beaconId = msg.beaconId.replace(/[^0-9,-]/g, '');
          if (beaconId && !activeRoom.activatedBeacons.has(beaconId)) {
            activeRoom.activatedBeacons.add(beaconId);
            broadcastRoom(activeRoom, {
              type: 'beacon:lit',
              beaconId,
              byName: entry.state.name,
              totalLit: activeRoom.activatedBeacons.size,
            });
          }
        }
      } else if (type === 'chat') {
        const now = Date.now();
        if (now - lastChatAt < 350) return;
        lastChatAt = now;
        if (typeof msg.text !== 'string') return;
        const text = msg.text.trim().slice(0, 180);
        if (!text) return;

        const chatMsg: ChatMessage = {
          id: crypto.randomUUID().slice(0, 8),
          senderId: clientId,
          senderName: entry.state.name,
          text,
          timestamp: now,
        };
        activeRoom.chatHistory.push(chatMsg);
        if (activeRoom.chatHistory.length > 25) {
          activeRoom.chatHistory.shift();
        }
        broadcastRoom(activeRoom, { type: 'chat:msg', message: chatMsg });
      }
    });

    ws.on('close', () => {
      if (activeRoom && activeRoom.players.has(clientId)) {
        activeRoom.players.delete(clientId);
        broadcastRoom(activeRoom, { type: 'player:leave', id: clientId });
        if (activeRoom.players.size === 0) {
          rooms.delete(activeRoom.id);
        }
      }
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Rimbara server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
