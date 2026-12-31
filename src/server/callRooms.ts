export type CallMode = 'audio' | 'video';

export interface PeerState {
  peerId: string;
  displayName: string;
  mode: CallMode;
  audioEnabled: boolean;
  videoEnabled: boolean;
  joinedAt: number;
}

export const MAX_ROOM_PEERS = 4;

export function sanitizeRoomId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  if (cleaned.length < 3 || cleaned.length > 64) return null;
  return cleaned;
}

export function sanitizeDisplayName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Guest';
  const cleaned = raw.trim().slice(0, 48);
  return cleaned || 'Guest';
}

export class CallRoomStore {
  private readonly rooms = new Map<string, Map<string, PeerState>>();

  join(input: {
    roomId: string;
    peerId: string;
    displayName: string;
    mode: CallMode;
    now?: number;
  }): { ok: true; peer: PeerState; existingPeers: PeerState[]; isReconnect: boolean } | { ok: false; reason: string } {
    const { roomId, peerId, displayName, mode, now = Date.now() } = input;
    let room = this.rooms.get(roomId);
    if (!room) {
      room = new Map();
      this.rooms.set(roomId, room);
    }

    const existing = room.get(peerId);
    if (!existing && room.size >= MAX_ROOM_PEERS) {
      return { ok: false, reason: 'This call room is full (max 4 participants).' };
    }

    const peer: PeerState = {
      peerId,
      displayName: sanitizeDisplayName(displayName),
      mode,
      audioEnabled: existing ? existing.audioEnabled : true,
      videoEnabled: mode === 'video' ? (existing ? existing.videoEnabled : true) : false,
      joinedAt: existing ? existing.joinedAt : now,
    };

    const existingPeers = Array.from(room.values()).filter((p) => p.peerId !== peerId);
    room.set(peerId, peer);

    return { ok: true, peer, existingPeers, isReconnect: Boolean(existing) };
  }

  updateMediaState(
    roomId: string,
    peerId: string,
    update: { audioEnabled?: boolean; videoEnabled?: boolean; mode?: CallMode }
  ): PeerState | null {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const peer = room.get(peerId);
    if (!peer) return null;

    if (typeof update.audioEnabled === 'boolean') peer.audioEnabled = update.audioEnabled;
    if (typeof update.videoEnabled === 'boolean') peer.videoEnabled = update.videoEnabled;
    if (update.mode === 'audio' || update.mode === 'video') peer.mode = update.mode;

    room.set(peerId, peer);
    return { ...peer };
  }

  leave(roomId: string, peerId: string): boolean {
    const room = this.rooms.get(roomId);
    if (!room) return false;
    const removed = room.delete(peerId);
    if (room.size === 0) {
      this.rooms.delete(roomId);
    }
    return removed;
  }

  getPeers(roomId: string): PeerState[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];
    return Array.from(room.values());
  }

  getCount(roomId: string): number {
    return this.rooms.get(roomId)?.size ?? 0;
  }

  hasPeer(roomId: string, peerId: string): boolean {
    return Boolean(this.rooms.get(roomId)?.has(peerId));
  }
}
