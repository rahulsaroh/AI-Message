export type RingCallMode = 'audio' | 'video';

export interface OnlineDirectoryEntry {
  phoneDigits: string;
  phone: string;
  displayName: string;
  socketCount: number;
  publicKeyJwk?: Record<string, unknown>;
}

export interface PendingRingInvite {
  callId: string;
  roomId: string;
  fromPhoneDigits: string;
  fromPhone: string;
  fromName: string;
  toPhoneDigits: string;
  toPhone: string;
  mode: RingCallMode;
  createdAt: number;
}

export function normalizeDirectoryPhone(raw: unknown): { phoneDigits: string; phone: string } | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return {
    phoneDigits: digits,
    phone: hasPlus ? `+${digits}` : `+${digits}`,
  };
}

export function sanitizeDirectoryName(raw: unknown, fallbackPhone: string): string {
  if (typeof raw !== 'string') return fallbackPhone;
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, 40);
  return cleaned || fallbackPhone;
}

interface SocketRecord {
  socketId: string;
  phoneDigits: string;
  phone: string;
  displayName: string;
  publicKeyJwk?: Record<string, unknown>;
}

function sanitizePublicKeyJwk(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const jwk = raw as Record<string, unknown>;
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') {
    return undefined;
  }
  return {
    kty: 'EC',
    crv: 'P-256',
    x: jwk.x.slice(0, 128),
    y: jwk.y.slice(0, 128),
  };
}

export const RING_TIMEOUT_MS = 45_000;

export class CallDirectoryStore {
  private sockets = new Map<string, SocketRecord>();
  private byPhone = new Map<string, Set<string>>();
  private invites = new Map<string, PendingRingInvite>();

  register(
    socketId: string,
    rawPhone: unknown,
    rawName: unknown,
    rawPublicKeyJwk?: unknown
  ): SocketRecord | null {
    const normalized = normalizeDirectoryPhone(rawPhone);
    if (!normalized) return null;

    // Unregister previous phone binding on this socket if changed
    const existing = this.sockets.get(socketId);
    if (existing && existing.phoneDigits !== normalized.phoneDigits) {
      this.unregister(socketId);
    }

    const displayName = sanitizeDirectoryName(rawName, normalized.phone);
    const publicKeyJwk = sanitizePublicKeyJwk(rawPublicKeyJwk);
    const record: SocketRecord = {
      socketId,
      phoneDigits: normalized.phoneDigits,
      phone: normalized.phone,
      displayName,
      ...(publicKeyJwk ? { publicKeyJwk } : {}),
    };

    this.sockets.set(socketId, record);
    let set = this.byPhone.get(normalized.phoneDigits);
    if (!set) {
      set = new Set();
      this.byPhone.set(normalized.phoneDigits, set);
    }
    set.add(socketId);
    return record;
  }

  unregister(socketId: string): { removed: SocketRecord | null; cancelledInvites: PendingRingInvite[] } {
    const record = this.sockets.get(socketId) ?? null;
    if (!record) return { removed: null, cancelledInvites: [] };

    this.sockets.delete(socketId);
    const set = this.byPhone.get(record.phoneDigits);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) {
        this.byPhone.delete(record.phoneDigits);
      }
    }

    const cancelledInvites: PendingRingInvite[] = [];
    // If caller no longer has any active sockets, cancel their outgoing pending invites
    if (!this.byPhone.has(record.phoneDigits)) {
      for (const [callId, invite] of this.invites.entries()) {
        if (invite.fromPhoneDigits === record.phoneDigits) {
          this.invites.delete(callId);
          cancelledInvites.push(invite);
        }
      }
    }

    return { removed: record, cancelledInvites };
  }

  getSocketIdsForPhone(rawPhone: unknown): string[] {
    const normalized = normalizeDirectoryPhone(rawPhone);
    if (!normalized) return [];
    const set = this.byPhone.get(normalized.phoneDigits);
    return set ? Array.from(set) : [];
  }

  isPhoneOnline(rawPhone: unknown): boolean {
    return this.getSocketIdsForPhone(rawPhone).length > 0;
  }

  getSocketRecord(socketId: string): SocketRecord | null {
    return this.sockets.get(socketId) ?? null;
  }

  listOnline(): OnlineDirectoryEntry[] {
    const entries: OnlineDirectoryEntry[] = [];
    for (const [phoneDigits, set] of this.byPhone.entries()) {
      let rec: SocketRecord | undefined;
      for (const id of set) {
        const candidate = this.sockets.get(id);
        if (!candidate) continue;
        if (!rec || (!rec.publicKeyJwk && candidate.publicKeyJwk)) {
          rec = candidate;
        }
      }
      if (!rec) continue;
      entries.push({
        phoneDigits,
        phone: rec.phone,
        displayName: rec.displayName,
        socketCount: set.size,
        ...(rec.publicKeyJwk ? { publicKeyJwk: rec.publicKeyJwk } : {}),
      });
    }
    return entries.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  createInvite(params: {
    callId: string;
    roomId: string;
    fromSocketId: string;
    toPhone: unknown;
    mode: RingCallMode;
    now?: number;
  }): { ok: true; invite: PendingRingInvite; recipientSocketIds: string[] } | { ok: false; reason: string } {
    this.pruneExpired(params.now);
    const caller = this.sockets.get(params.fromSocketId);
    if (!caller) {
      return { ok: false, reason: 'Sign in with your phone number first to ring others.' };
    }
    const target = normalizeDirectoryPhone(params.toPhone);
    if (!target) {
      return { ok: false, reason: 'Enter a valid recipient phone number.' };
    }
    if (target.phoneDigits === caller.phoneDigits) {
      return { ok: false, reason: 'Cannot ring your own phone number.' };
    }

    const recipientSocketIds = this.getSocketIdsForPhone(target.phoneDigits);
    if (recipientSocketIds.length === 0) {
      return {
        ok: false,
        reason: 'Recipient is not currently open in Postline — share the invite link or QR code instead.',
      };
    }

    const invite: PendingRingInvite = {
      callId: params.callId,
      roomId: params.roomId,
      fromPhoneDigits: caller.phoneDigits,
      fromPhone: caller.phone,
      fromName: caller.displayName,
      toPhoneDigits: target.phoneDigits,
      toPhone: target.phone,
      mode: params.mode,
      createdAt: params.now ?? Date.now(),
    };

    this.invites.set(params.callId, invite);
    return { ok: true, invite, recipientSocketIds };
  }

  resolveInvite(
    callId: string,
    actorSocketId: string,
    expectedRole: 'callee' | 'caller'
  ): PendingRingInvite | null {
    const invite = this.invites.get(callId);
    if (!invite) return null;
    const actor = this.sockets.get(actorSocketId);
    if (!actor) return null;
    if (expectedRole === 'callee' && actor.phoneDigits !== invite.toPhoneDigits) {
      return null;
    }
    if (expectedRole === 'caller' && actor.phoneDigits !== invite.fromPhoneDigits) {
      return null;
    }
    this.invites.delete(callId);
    return invite;
  }

  pruneExpired(now: number = Date.now()): PendingRingInvite[] {
    const expired: PendingRingInvite[] = [];
    for (const [callId, invite] of this.invites.entries()) {
      if (now - invite.createdAt > RING_TIMEOUT_MS) {
        this.invites.delete(callId);
        expired.push(invite);
      }
    }
    return expired;
  }
}
