import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  CallRoomStore,
  sanitizeDisplayName,
  sanitizeRoomId,
} from './src/server/callRooms';
import type { CallMode } from './src/server/callRooms';
import { CallDirectoryStore, normalizeDirectoryPhone } from './src/server/callDirectory';
import { fetchLinkPreview } from './src/server/linkPreview';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface SocketMeta {
  roomId: string | null;
  peerId: string | null;
}

const roomStore = new CallRoomStore();
const directoryStore = new CallDirectoryStore();
const peerSockets = new Map<string, Map<string, WebSocket>>();
const allSockets = new Map<string, WebSocket>();

function broadcastOnlineDirectory(): void {
  const payload = JSON.stringify({
    type: 'presence:online-list',
    users: directoryStore.listOnline(),
  });
  for (const client of allSockets.values()) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

function sendToSocketIds(socketIds: string[], payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);
  for (const id of socketIds) {
    const client = allSockets.get(id);
    if (client && client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

function registerPeerSocket(roomId: string, peerId: string, ws: WebSocket): void {
  let map = peerSockets.get(roomId);
  if (!map) {
    map = new Map();
    peerSockets.set(roomId, map);
  }
  map.set(peerId, ws);
}

function removePeerSocket(roomId: string, peerId: string, ws: WebSocket): void {
  const map = peerSockets.get(roomId);
  if (!map) return;
  if (map.get(peerId) === ws) {
    map.delete(peerId);
  }
  if (map.size === 0) {
    peerSockets.delete(roomId);
  }
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRoom(roomId: string, excludePeerId: string | null, payload: Record<string, unknown>): void {
  const map = peerSockets.get(roomId);
  if (!map) return;
  const serialized = JSON.stringify(payload);
  for (const [peerId, client] of map.entries()) {
    if (excludePeerId && peerId === excludePeerId) continue;
    if (client.readyState === WebSocket.OPEN) {
      client.send(serialized);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/calls/health', (_req, res) => {
    res.json({ ok: true, service: 'postline-call-signaling' });
  });

  app.get('/api/calls/ice-config', (_req, res) => {
    const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    if (process.env.TURN_URL) {
      iceServers.push({
        urls: process.env.TURN_URL,
        ...(process.env.TURN_USERNAME ? { username: process.env.TURN_USERNAME } : {}),
        ...(process.env.TURN_CREDENTIAL ? { credential: process.env.TURN_CREDENTIAL } : {}),
      });
    }
    res.json({ iceServers, hasTurn: Boolean(process.env.TURN_URL) });
  });

  app.get('/api/calls/rooms/:roomId', (req, res) => {
    const roomId = sanitizeRoomId(req.params.roomId);
    if (!roomId) {
      res.status(400).json({ error: 'Invalid room ID' });
      return;
    }
    res.json({ roomId, participantCount: roomStore.getCount(roomId) });
  });

  app.get('/api/calls/presence/:phone', (req, res) => {
    const normalized = normalizeDirectoryPhone(req.params.phone);
    if (!normalized) {
      res.status(400).json({ error: 'Invalid phone number' });
      return;
    }
    res.json({
      phone: normalized.phone,
      online: directoryStore.isPhoneOnline(normalized.phoneDigits),
    });
  });

  app.get('/api/link-preview', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const result = await fetchLinkPreview(rawUrl);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result.data);
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/calls') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    const socketId = randomUUID();
    allSockets.set(socketId, ws);
    const meta: SocketMeta = { roomId: null, peerId: null };

    const detachCurrentPeer = () => {
      if (!meta.roomId || !meta.peerId) return;
      const roomId = meta.roomId;
      const peerId = meta.peerId;
      removePeerSocket(roomId, peerId, ws);
      const map = peerSockets.get(roomId);
      // Only remove peer from authoritative state if no newer socket replaced it
      if (!map || !map.has(peerId)) {
        const removed = roomStore.leave(roomId, peerId);
        if (removed) {
          broadcastToRoom(roomId, null, { type: 'call:peer-left', peerId });
        }
      }
      meta.roomId = null;
      meta.peerId = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'call:error', message: 'Invalid JSON payload' });
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'presence:register') {
        const record = directoryStore.register(socketId, msg.phone, msg.displayName, msg.publicKeyJwk);
        if (!record) {
          sendJson(ws, { type: 'presence:error', message: 'Enter a valid phone number (7–15 digits).' });
          return;
        }
        sendJson(ws, {
          type: 'presence:registered',
          user: {
            phone: record.phone,
            phoneDigits: record.phoneDigits,
            displayName: record.displayName,
            ...(record.publicKeyJwk ? { publicKeyJwk: record.publicKeyJwk } : {}),
          },
          users: directoryStore.listOnline(),
        });
        broadcastOnlineDirectory();
        return;
      }

      if (type === 'presence:unregister') {
        const { removed, cancelledInvites } = directoryStore.unregister(socketId);
        for (const invite of cancelledInvites) {
          sendToSocketIds(directoryStore.getSocketIdsForPhone(invite.toPhoneDigits), {
            type: 'ring:cancelled',
            callId: invite.callId,
          });
        }
        if (removed) {
          broadcastOnlineDirectory();
        }
        return;
      }

      if (type === 'ring:invite') {
        const callId = typeof msg.callId === 'string' ? msg.callId.trim().slice(0, 64) : '';
        const roomId = sanitizeRoomId(msg.roomId);
        const mode: CallMode = msg.mode === 'audio' ? 'audio' : 'video';
        if (!callId || !roomId) {
          sendJson(ws, { type: 'ring:sent', callId, delivered: false, reason: 'Invalid call ID or room ID.' });
          return;
        }
        const result = directoryStore.createInvite({
          callId,
          roomId,
          fromSocketId: socketId,
          toPhone: msg.toPhone,
          mode,
        });
        if (!result.ok) {
          sendJson(ws, { type: 'ring:sent', callId, delivered: false, reason: result.reason });
          return;
        }
        sendToSocketIds(result.recipientSocketIds, {
          type: 'ring:incoming',
          invite: {
            callId: result.invite.callId,
            roomId: result.invite.roomId,
            fromPhone: result.invite.fromPhone,
            fromName: result.invite.fromName,
            toPhone: result.invite.toPhone,
            mode: result.invite.mode,
            createdAt: result.invite.createdAt,
          },
        });
        sendJson(ws, {
          type: 'ring:sent',
          callId,
          delivered: true,
          toPhone: result.invite.toPhone,
        });
        return;
      }

      if (type === 'ring:accept') {
        const callId = typeof msg.callId === 'string' ? msg.callId.trim() : '';
        const invite = directoryStore.resolveInvite(callId, socketId, 'callee');
        if (!invite) return;
        const actor = directoryStore.getSocketRecord(socketId);
        sendToSocketIds(directoryStore.getSocketIdsForPhone(invite.fromPhoneDigits), {
          type: 'ring:accepted',
          callId: invite.callId,
          roomId: invite.roomId,
          mode: invite.mode,
          byPhone: actor?.phone ?? invite.toPhone,
          byName: actor?.displayName ?? invite.toPhone,
        });
        // Dismiss ring banner on callee's other open tabs
        const otherCalleeTabs = directoryStore
          .getSocketIdsForPhone(invite.toPhoneDigits)
          .filter((id) => id !== socketId);
        sendToSocketIds(otherCalleeTabs, {
          type: 'ring:cancelled',
          callId: invite.callId,
        });
        return;
      }

      if (type === 'ring:decline') {
        const callId = typeof msg.callId === 'string' ? msg.callId.trim() : '';
        const invite = directoryStore.resolveInvite(callId, socketId, 'callee');
        if (!invite) return;
        const actor = directoryStore.getSocketRecord(socketId);
        sendToSocketIds(directoryStore.getSocketIdsForPhone(invite.fromPhoneDigits), {
          type: 'ring:declined',
          callId: invite.callId,
          byPhone: actor?.phone ?? invite.toPhone,
          byName: actor?.displayName ?? invite.toPhone,
        });
        const otherCalleeTabs = directoryStore
          .getSocketIdsForPhone(invite.toPhoneDigits)
          .filter((id) => id !== socketId);
        sendToSocketIds(otherCalleeTabs, {
          type: 'ring:cancelled',
          callId: invite.callId,
        });
        return;
      }

      if (type === 'ring:cancel') {
        const callId = typeof msg.callId === 'string' ? msg.callId.trim() : '';
        const invite = directoryStore.resolveInvite(callId, socketId, 'caller');
        if (!invite) return;
        sendToSocketIds(directoryStore.getSocketIdsForPhone(invite.toPhoneDigits), {
          type: 'ring:cancelled',
          callId: invite.callId,
        });
        return;
      }

      if (type === 'chat:send') {
        const sender = directoryStore.getSocketRecord(socketId);
        const toNormalized = normalizeDirectoryPhone(msg.toPhone);
        const messageId = typeof msg.messageId === 'string' ? msg.messageId.trim().slice(0, 64) : '';
        const text = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : '';
        const timestamp = typeof msg.timestamp === 'number' && Number.isFinite(msg.timestamp) ? msg.timestamp : Date.now();
        const rawAttachment = msg.attachment && typeof msg.attachment === 'object' ? (msg.attachment as Record<string, unknown>) : null;
        let attachment:
          | {
              type: 'image' | 'audio' | 'file' | 'location' | 'contact';
              url: string;
              name?: string;
              sizeBytes?: number;
              durationSec?: number;
              mimeType?: string;
              latitude?: number;
              longitude?: number;
              contactName?: string;
              contactPhone?: string;
            }
          | undefined;
        if (rawAttachment && typeof rawAttachment.url === 'string') {
          const url = rawAttachment.url;
          const attType = rawAttachment.type;
          const isSafeMediaData =
            url.startsWith('data:image/') ||
            url.startsWith('data:audio/') ||
            url.startsWith('data:application/') ||
            url.startsWith('data:text/');
          const isSafeHttp = url.startsWith('https://') || url.startsWith('http://');
          if (
            (attType === 'image' || attType === 'audio') &&
            (url.startsWith('data:image/') || url.startsWith('data:audio/'))
          ) {
            attachment = {
              type: attType,
              url,
              name: typeof rawAttachment.name === 'string' ? rawAttachment.name.slice(0, 120) : undefined,
              durationSec: typeof rawAttachment.durationSec === 'number' ? rawAttachment.durationSec : undefined,
              mimeType: typeof rawAttachment.mimeType === 'string' ? rawAttachment.mimeType.slice(0, 64) : undefined,
            };
          } else if (attType === 'file' && isSafeMediaData) {
            attachment = {
              type: 'file',
              url,
              name: typeof rawAttachment.name === 'string' ? rawAttachment.name.slice(0, 160) : undefined,
              sizeBytes: typeof rawAttachment.sizeBytes === 'number' ? rawAttachment.sizeBytes : undefined,
              mimeType: typeof rawAttachment.mimeType === 'string' ? rawAttachment.mimeType.slice(0, 80) : undefined,
            };
          } else if (attType === 'location' && isSafeHttp) {
            attachment = {
              type: 'location',
              url: url.slice(0, 500),
              name: typeof rawAttachment.name === 'string' ? rawAttachment.name.slice(0, 120) : undefined,
              latitude: typeof rawAttachment.latitude === 'number' ? rawAttachment.latitude : undefined,
              longitude: typeof rawAttachment.longitude === 'number' ? rawAttachment.longitude : undefined,
            };
          } else if (attType === 'contact' && url.startsWith('data:text/vcard')) {
            attachment = {
              type: 'contact',
              url: url.slice(0, 4000),
              contactName: typeof rawAttachment.contactName === 'string' ? rawAttachment.contactName.slice(0, 120) : undefined,
              contactPhone: typeof rawAttachment.contactPhone === 'string' ? rawAttachment.contactPhone.slice(0, 40) : undefined,
            };
          }
        }
        const rawReply = msg.replyTo && typeof msg.replyTo === 'object' ? (msg.replyTo as Record<string, unknown>) : null;
        const replyTo =
          rawReply && typeof rawReply.id === 'string' && typeof rawReply.text === 'string'
            ? {
                id: rawReply.id.slice(0, 64),
                senderName: typeof rawReply.senderName === 'string' ? rawReply.senderName.slice(0, 80) : 'Contact',
                text: rawReply.text.slice(0, 240),
              }
            : undefined;

        const rawEncrypted = msg.encrypted && typeof msg.encrypted === 'object' ? (msg.encrypted as Record<string, unknown>) : null;
        const encrypted =
          rawEncrypted &&
          rawEncrypted.alg === 'ECDH-P256+AES-GCM-256' &&
          typeof rawEncrypted.iv === 'string' &&
          typeof rawEncrypted.ct === 'string' &&
          rawEncrypted.senderPublicKeyJwk &&
          typeof rawEncrypted.senderPublicKeyJwk === 'object'
            ? {
                alg: 'ECDH-P256+AES-GCM-256',
                iv: rawEncrypted.iv.slice(0, 64),
                ct: rawEncrypted.ct.slice(0, 12000),
                senderPublicKeyJwk: rawEncrypted.senderPublicKeyJwk,
              }
            : undefined;

        if (!sender || !toNormalized || !messageId || (!text.trim() && !attachment && !encrypted)) {
          sendJson(ws, {
            type: 'chat:sent',
            messageId,
            delivered: false,
            status: 'sent',
            reason: !sender ? 'Sign in with a phone number to send live internet chat.' : 'Invalid message payload.',
          });
          return;
        }

        const recipientSockets = directoryStore.getSocketIdsForPhone(toNormalized.phoneDigits);
        const delivered = recipientSockets.length > 0;

        if (delivered) {
          sendToSocketIds(recipientSockets, {
            type: 'chat:incoming',
            message: {
              id: messageId,
              fromPhone: sender.phone,
              fromPhoneDigits: sender.phoneDigits,
              fromName: sender.displayName,
              toPhone: toNormalized.phone,
              text: encrypted ? '' : text,
              ...(encrypted ? { encrypted } : {}),
              timestamp,
              replyTo,
              attachment,
            },
          });
        }

        sendJson(ws, {
          type: 'chat:sent',
          messageId,
          toPhone: toNormalized.phone,
          delivered,
          status: delivered ? 'delivered' : 'sent',
        });
        return;
      }

      if (type === 'chat:typing') {
        const sender = directoryStore.getSocketRecord(socketId);
        const toNormalized = normalizeDirectoryPhone(msg.toPhone);
        if (!sender || !toNormalized) return;
        const recipientSockets = directoryStore.getSocketIdsForPhone(toNormalized.phoneDigits);
        sendToSocketIds(recipientSockets, {
          type: 'chat:typing',
          fromPhone: sender.phone,
          fromPhoneDigits: sender.phoneDigits,
          isTyping: Boolean(msg.isTyping),
        });
        return;
      }

      if (type === 'chat:react') {
        const sender = directoryStore.getSocketRecord(socketId);
        const toNormalized = normalizeDirectoryPhone(msg.toPhone);
        const messageId = typeof msg.messageId === 'string' ? msg.messageId.trim().slice(0, 64) : '';
        const emoji = typeof msg.emoji === 'string' ? msg.emoji.trim().slice(0, 8) : '';
        if (!sender || !toNormalized || !messageId || !emoji) return;
        const recipientSockets = directoryStore.getSocketIdsForPhone(toNormalized.phoneDigits);
        sendToSocketIds(recipientSockets, {
          type: 'chat:react',
          fromPhone: sender.phone,
          fromPhoneDigits: sender.phoneDigits,
          messageId,
          emoji,
        });
        return;
      }

      if (type === 'chat:read') {
        const sender = directoryStore.getSocketRecord(socketId);
        const toNormalized = normalizeDirectoryPhone(msg.toPhone);
        if (!sender || !toNormalized) return;
        const recipientSockets = directoryStore.getSocketIdsForPhone(toNormalized.phoneDigits);
        sendToSocketIds(recipientSockets, {
          type: 'chat:read',
          fromPhone: sender.phone,
          fromPhoneDigits: sender.phoneDigits,
          upToTimestamp: typeof msg.upToTimestamp === 'number' ? msg.upToTimestamp : Date.now(),
        });
        return;
      }

      if (type === 'call:join') {
        const roomId = sanitizeRoomId(msg.roomId);
        const peerId = typeof msg.peerId === 'string' ? msg.peerId.trim().slice(0, 64) : '';
        const mode: CallMode = msg.mode === 'audio' ? 'audio' : 'video';
        const displayName = sanitizeDisplayName(msg.displayName);

        if (!roomId || !peerId) {
          sendJson(ws, { type: 'call:error', message: 'Valid roomId and peerId are required.' });
          return;
        }

        if (meta.roomId && (meta.roomId !== roomId || meta.peerId !== peerId)) {
          detachCurrentPeer();
        }

        const result = roomStore.join({ roomId, peerId, displayName, mode });
        if (!result.ok) {
          sendJson(ws, { type: 'call:error', message: result.reason });
          return;
        }

        meta.roomId = roomId;
        meta.peerId = peerId;
        registerPeerSocket(roomId, peerId, ws);

        sendJson(ws, {
          type: 'call:room-state',
          roomId,
          self: result.peer,
          peers: result.existingPeers,
        });

        broadcastToRoom(roomId, peerId, {
          type: 'call:peer-joined',
          peer: result.peer,
        });
        return;
      }

      if (type === 'call:leave') {
        detachCurrentPeer();
        return;
      }

      if (!meta.roomId || !meta.peerId) {
        sendJson(ws, { type: 'call:error', message: 'Join a call room first.' });
        return;
      }

      if (type === 'call:media-state') {
        const updated = roomStore.updateMediaState(meta.roomId, meta.peerId, {
          audioEnabled: typeof msg.audioEnabled === 'boolean' ? msg.audioEnabled : undefined,
          videoEnabled: typeof msg.videoEnabled === 'boolean' ? msg.videoEnabled : undefined,
          mode: msg.mode === 'audio' || msg.mode === 'video' ? msg.mode : undefined,
        });
        if (updated) {
          broadcastToRoom(meta.roomId, meta.peerId, {
            type: 'call:media-state',
            peerId: meta.peerId,
            audioEnabled: updated.audioEnabled,
            videoEnabled: updated.videoEnabled,
            mode: updated.mode,
          });
        }
        return;
      }

      if (type === 'call:offer' || type === 'call:answer' || type === 'call:ice') {
        const targetPeerId = typeof msg.targetPeerId === 'string' ? msg.targetPeerId : '';
        const targetSocket = peerSockets.get(meta.roomId)?.get(targetPeerId);
        if (!targetSocket) return;
        const senderPeer =
          type === 'call:offer'
            ? roomStore.getPeers(meta.roomId).find((p) => p.peerId === meta.peerId)
            : undefined;
        sendJson(targetSocket, {
          type,
          fromPeerId: meta.peerId,
          ...(senderPeer
            ? {
                fromPeer: {
                  peerId: senderPeer.peerId,
                  displayName: senderPeer.displayName,
                  mode: senderPeer.mode,
                  audioEnabled: senderPeer.audioEnabled,
                  videoEnabled: senderPeer.videoEnabled,
                },
              }
            : {}),
          sdp: msg.sdp,
          candidate: msg.candidate,
        });
      }
    });

    const handleSocketClose = () => {
      detachCurrentPeer();
      allSockets.delete(socketId);
      const { removed, cancelledInvites } = directoryStore.unregister(socketId);
      for (const invite of cancelledInvites) {
        sendToSocketIds(directoryStore.getSocketIdsForPhone(invite.toPhoneDigits), {
          type: 'ring:cancelled',
          callId: invite.callId,
        });
      }
      if (removed) {
        broadcastOnlineDirectory();
      }
    };

    ws.on('close', handleSocketClose);
    ws.on('error', handleSocketClose);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const enableHmr = process.env.DISABLE_HMR !== 'true' && process.env.ENABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: enableHmr ? { server } : false,
        ws: enableHmr ? undefined : false,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });
    if (!enableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Postline server listening on http://0.0.0.0:${PORT} (WebSocket signaling at /ws/calls)`);
  });
}

void startServer();
