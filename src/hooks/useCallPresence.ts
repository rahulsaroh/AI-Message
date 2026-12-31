import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { normalizePhoneNumber } from '../utils/phoneHelpers';
import { resolveCallWebSocketUrl } from '../utils/callHelpers';
import {
  decryptChatText,
  encryptChatText,
  generateDeviceKeypair,
} from '../utils/e2eeCrypto';
import type { EncryptedPayload, StoredDeviceKeypair } from '../utils/e2eeCrypto';
import type {
  CallMode,
  IncomingCallInvite,
  MessageAttachment,
  MessageReplyRef,
  OnlineUser,
  UserProfile,
} from '../types';

const KEYPAIR_STORAGE_KEY = 'postline_e2ee_keypair_v1';

export interface OutgoingRingState {
  callId: string;
  toPhone: string;
  status: 'sending' | 'ringing' | 'accepted' | 'declined' | 'offline';
  message?: string;
}

export interface IncomingLiveChatMessage {
  id: string;
  fromPhone: string;
  fromPhoneDigits: string;
  fromName: string;
  toPhone: string;
  text: string;
  timestamp: number;
  replyTo?: MessageReplyRef;
  attachment?: MessageAttachment;
  e2ee?: boolean;
  encrypted?: EncryptedPayload;
}

interface UseCallPresenceOptions {
  profile: UserProfile | null;
  onCallAccepted?: (payload: { callId: string; roomId: string; mode: CallMode; byName: string }) => void;
  onCallDeclined?: (payload: { callId: string; byName: string }) => void;
  onIncomingChat?: (msg: IncomingLiveChatMessage) => void;
  onChatSent?: (payload: { messageId: string; delivered: boolean; status: 'sent' | 'delivered'; e2ee?: boolean }) => void;
  onChatReact?: (payload: { fromPhoneDigits: string; messageId: string; emoji: string }) => void;
  onChatRead?: (payload: { fromPhoneDigits: string; upToTimestamp: number }) => void;
}

function createCallId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ring-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

async function loadOrCreateKeypair(): Promise<StoredDeviceKeypair | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  try {
    const raw = window.localStorage.getItem(KEYPAIR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredDeviceKeypair;
      if (parsed?.publicKeyJwk?.x && parsed?.privateKeyJwk?.d) {
        return parsed;
      }
    }
    const created = await generateDeviceKeypair();
    window.localStorage.setItem(KEYPAIR_STORAGE_KEY, JSON.stringify(created));
    return created;
  } catch {
    return null;
  }
}

export function useCallPresence({
  profile,
  onCallAccepted,
  onCallDeclined,
  onIncomingChat,
  onChatSent,
  onChatReact,
  onChatRead,
}: UseCallPresenceOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const typingTimeoutsRef = useRef<Map<string, number>>(new Map());
  const closedRef = useRef(false);
  const keypairRef = useRef<StoredDeviceKeypair | null>(null);
  const onlineUsersRef = useRef<OnlineUser[]>([]);

  const acceptedRef = useRef(onCallAccepted);
  const declinedRef = useRef(onCallDeclined);
  const incomingChatRef = useRef(onIncomingChat);
  const chatSentRef = useRef(onChatSent);
  const chatReactRef = useRef(onChatReact);
  const chatReadRef = useRef(onChatRead);

  acceptedRef.current = onCallAccepted;
  declinedRef.current = onCallDeclined;
  incomingChatRef.current = onIncomingChat;
  chatSentRef.current = onChatSent;
  chatReactRef.current = onChatReact;
  chatReadRef.current = onChatRead;

  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [devicePublicKeyJwk, setDevicePublicKeyJwk] = useState<JsonWebKey | null>(null);
  const [incomingInvite, setIncomingInvite] = useState<IncomingCallInvite | null>(null);
  const [outgoingRing, setOutgoingRing] = useState<OutgoingRingState | null>(null);
  const [typingByPhone, setTypingByPhone] = useState<Record<string, boolean>>({});

  useEffect(() => {
    onlineUsersRef.current = onlineUsers;
  }, [onlineUsers]);

  useEffect(() => {
    let active = true;
    void loadOrCreateKeypair().then((kp) => {
      if (!active || !kp) return;
      keypairRef.current = kp;
      setDevicePublicKeyJwk(kp.publicKeyJwk);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!profile?.phone) {
      setConnected(false);
      setOnlineUsers([]);
      setIncomingInvite(null);
      setOutgoingRing(null);
      setTypingByPhone({});
      return;
    }

    closedRef.current = false;

    const connect = async () => {
      if (closedRef.current) return;
      if (!keypairRef.current) {
        const kp = await loadOrCreateKeypair();
        if (kp) {
          keypairRef.current = kp;
          setDevicePublicKeyJwk(kp.publicKeyJwk);
        }
      }
      if (closedRef.current) return;

      const wsUrl = resolveCallWebSocketUrl({
        configuredUrl: import.meta.env.VITE_CALL_SERVER_URL,
        origin: typeof window !== 'undefined' ? window.location.origin : undefined,
        isNative: Capacitor.isNativePlatform(),
      });
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setConnected(false);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedRef.current) {
          ws.close();
          return;
        }
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'presence:register',
            phone: profile.phone,
            displayName: profile.displayName,
            publicKeyJwk: keypairRef.current?.publicKeyJwk,
          })
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'presence:registered' || type === 'presence:online-list') {
          const users = Array.isArray(msg.users) ? (msg.users as OnlineUser[]) : [];
          setOnlineUsers(users);
          return;
        }

        if (type === 'ring:incoming') {
          const raw = msg.invite;
          if (!raw || typeof raw !== 'object') return;
          const record = raw as Record<string, unknown>;
          const callId = typeof record.callId === 'string' ? record.callId.trim() : '';
          const roomId = typeof record.roomId === 'string' ? record.roomId.trim() : '';
          if (!callId || !roomId) return;
          const fromPhone = typeof record.fromPhone === 'string' ? record.fromPhone.trim() : '';
          const rawFromName = typeof record.fromName === 'string' ? record.fromName.trim() : '';
          const invite: IncomingCallInvite = {
            callId,
            roomId,
            fromPhone,
            fromName: rawFromName || fromPhone || 'Unknown Caller',
            toPhone: typeof record.toPhone === 'string' ? record.toPhone.trim() : '',
            mode: record.mode === 'audio' ? 'audio' : 'video',
            createdAt:
              typeof record.createdAt === 'number' && Number.isFinite(record.createdAt)
                ? record.createdAt
                : Date.now(),
          };
          setIncomingInvite(invite);
          return;
        }

        if (type === 'ring:cancelled') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          setIncomingInvite((prev) => (prev && prev.callId === callId ? null : prev));
          return;
        }

        if (type === 'ring:sent') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const delivered = Boolean(msg.delivered);
          const reason = typeof msg.reason === 'string' ? msg.reason : undefined;
          setOutgoingRing((prev) => {
            if (!prev || prev.callId !== callId) return prev;
            return {
              ...prev,
              status: delivered ? 'ringing' : 'offline',
              message: delivered ? `Ringing ${prev.toPhone}...` : reason,
            };
          });
          return;
        }

        if (type === 'ring:accepted') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const roomId = typeof msg.roomId === 'string' ? msg.roomId : '';
          const mode: CallMode = msg.mode === 'audio' ? 'audio' : 'video';
          const byName = typeof msg.byName === 'string' ? msg.byName : 'Participant';
          setOutgoingRing((prev) =>
            prev && prev.callId === callId ? { ...prev, status: 'accepted', message: `${byName} accepted` } : prev
          );
          acceptedRef.current?.({ callId, roomId, mode, byName });
          return;
        }

        if (type === 'ring:declined') {
          const callId = typeof msg.callId === 'string' ? msg.callId : '';
          const byName = typeof msg.byName === 'string' ? msg.byName : 'Recipient';
          setOutgoingRing((prev) =>
            prev && prev.callId === callId
              ? { ...prev, status: 'declined', message: `${byName} declined the call` }
              : prev
          );
          declinedRef.current?.({ callId, byName });
          return;
        }

        if (type === 'chat:incoming') {
          const raw = msg.message;
          if (!raw || typeof raw !== 'object') return;
          const payload = raw as IncomingLiveChatMessage;
          if (!payload?.id || !payload?.fromPhoneDigits) return;
          const safeFromPhone = typeof payload.fromPhone === 'string' ? payload.fromPhone.trim() : '';
          const normalizedPayload: IncomingLiveChatMessage = {
            ...payload,
            fromPhone: safeFromPhone,
            fromName:
              (typeof payload.fromName === 'string' ? payload.fromName.trim() : '') ||
              safeFromPhone ||
              'Unknown',
          };

          setTypingByPhone((prev) => {
            if (!prev[normalizedPayload.fromPhoneDigits]) return prev;
            const next = { ...prev };
            delete next[normalizedPayload.fromPhoneDigits];
            return next;
          });

          if (normalizedPayload.encrypted && keypairRef.current) {
            void decryptChatText(normalizedPayload.encrypted, keypairRef.current)
              .then((plaintext) => {
                incomingChatRef.current?.({ ...normalizedPayload, text: plaintext, e2ee: true });
              })
              .catch(() => {
                incomingChatRef.current?.({
                  ...normalizedPayload,
                  text: '[Unable to decrypt message — sender key changed]',
                  e2ee: true,
                });
              });
          } else {
            incomingChatRef.current?.(normalizedPayload);
          }
          return;
        }

        if (type === 'chat:sent') {
          const messageId = typeof msg.messageId === 'string' ? msg.messageId : '';
          if (messageId) {
            chatSentRef.current?.({
              messageId,
              delivered: Boolean(msg.delivered),
              status: msg.status === 'delivered' ? 'delivered' : 'sent',
            });
          }
          return;
        }

        if (type === 'chat:typing') {
          const fromDigits = typeof msg.fromPhoneDigits === 'string' ? msg.fromPhoneDigits : '';
          if (!fromDigits) return;
          const isTyping = Boolean(msg.isTyping);
          const prevTimer = typingTimeoutsRef.current.get(fromDigits);
          if (prevTimer) window.clearTimeout(prevTimer);

          setTypingByPhone((prev) => {
            if (isTyping) return { ...prev, [fromDigits]: true };
            if (!prev[fromDigits]) return prev;
            const next = { ...prev };
            delete next[fromDigits];
            return next;
          });

          if (isTyping) {
            const timer = window.setTimeout(() => {
              setTypingByPhone((prev) => {
                if (!prev[fromDigits]) return prev;
                const next = { ...prev };
                delete next[fromDigits];
                return next;
              });
              typingTimeoutsRef.current.delete(fromDigits);
            }, 4000);
            typingTimeoutsRef.current.set(fromDigits, timer);
          }
          return;
        }

        if (type === 'chat:react') {
          const fromDigits = typeof msg.fromPhoneDigits === 'string' ? msg.fromPhoneDigits : '';
          const messageId = typeof msg.messageId === 'string' ? msg.messageId : '';
          const emoji = typeof msg.emoji === 'string' ? msg.emoji : '';
          if (fromDigits && messageId && emoji) {
            chatReactRef.current?.({ fromPhoneDigits: fromDigits, messageId, emoji });
          }
          return;
        }

        if (type === 'chat:read') {
          const fromDigits = typeof msg.fromPhoneDigits === 'string' ? msg.fromPhoneDigits : '';
          const upToTimestamp = typeof msg.upToTimestamp === 'number' ? msg.upToTimestamp : Date.now();
          if (fromDigits) {
            chatReadRef.current?.({ fromPhoneDigits: fromDigits, upToTimestamp });
          }
        }
      };

      ws.onclose = () => {
        if (closedRef.current) return;
        setConnected(false);
        reconnectTimerRef.current = window.setTimeout(() => {
          void connect();
        }, 2000);
      };

      ws.onerror = () => {
        if (closedRef.current) return;
        setConnected(false);
      };
    };

    void connect();

    return () => {
      closedRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      for (const timer of typingTimeoutsRef.current.values()) {
        window.clearTimeout(timer);
      }
      typingTimeoutsRef.current.clear();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'presence:unregister' }));
      }
      ws?.close();
      wsRef.current = null;
    };
  }, [profile?.phone, profile?.displayName]);

  const sendRingInvite = useCallback((toPhone: string, roomId: string, mode: CallMode): string | null => {
    const ws = wsRef.current;
    const normalized = normalizePhoneNumber(toPhone);
    if (!ws || ws.readyState !== WebSocket.OPEN || !normalized) return null;

    const callId = createCallId();
    setOutgoingRing({
      callId,
      toPhone: normalized,
      status: 'sending',
      message: `Calling ${normalized}...`,
    });
    ws.send(
      JSON.stringify({
        type: 'ring:invite',
        callId,
        toPhone: normalized,
        roomId,
        mode,
      })
    );
    return callId;
  }, []);

  const cancelOutgoingRing = useCallback((callId?: string) => {
    setOutgoingRing((prev) => {
      const targetId = callId ?? prev?.callId;
      if (targetId && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ring:cancel', callId: targetId }));
      }
      return null;
    });
  }, []);

  const acceptIncomingCall = useCallback((): IncomingCallInvite | null => {
    const current = incomingInvite;
    if (!current) return null;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ring:accept', callId: current.callId }));
    }
    setIncomingInvite(null);
    return current;
  }, [incomingInvite]);

  const declineIncomingCall = useCallback(() => {
    const current = incomingInvite;
    if (!current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ring:decline', callId: current.callId }));
    }
    setIncomingInvite(null);
  }, [incomingInvite]);

  const clearOutgoingRing = useCallback(() => {
    setOutgoingRing(null);
  }, []);

  const sendChatMessage = useCallback(
    async (payload: {
      messageId: string;
      toPhone: string;
      text: string;
      timestamp: number;
      replyTo?: MessageReplyRef;
      attachment?: MessageAttachment;
    }): Promise<{ relayed: boolean; e2ee: boolean }> => {
      const ws = wsRef.current;
      const normalized = normalizePhoneNumber(payload.toPhone);
      if (!ws || ws.readyState !== WebSocket.OPEN || !normalized) {
        return { relayed: false, e2ee: false };
      }

      const targetDigits = normalized.replace(/\D/g, '');
      const recipient = onlineUsersRef.current.find((u) => u.phoneDigits === targetDigits);
      let encrypted: EncryptedPayload | undefined;
      let textToSend = payload.text;

      if (payload.text && recipient?.publicKeyJwk && keypairRef.current) {
        try {
          encrypted = await encryptChatText(
            payload.text,
            keypairRef.current,
            recipient.publicKeyJwk
          );
          textToSend = '';
        } catch {
          encrypted = undefined;
        }
      }

      ws.send(
        JSON.stringify({
          type: 'chat:send',
          messageId: payload.messageId,
          toPhone: normalized,
          text: textToSend,
          encrypted,
          timestamp: payload.timestamp,
          replyTo: payload.replyTo,
          attachment: payload.attachment,
        })
      );
      return { relayed: true, e2ee: Boolean(encrypted) };
    },
    []
  );

  const sendChatTyping = useCallback((toPhone: string, isTyping: boolean) => {
    const ws = wsRef.current;
    const normalized = normalizePhoneNumber(toPhone);
    if (!ws || ws.readyState !== WebSocket.OPEN || !normalized) return;
    ws.send(JSON.stringify({ type: 'chat:typing', toPhone: normalized, isTyping }));
  }, []);

  const sendChatReaction = useCallback((toPhone: string, messageId: string, emoji: string) => {
    const ws = wsRef.current;
    const normalized = normalizePhoneNumber(toPhone);
    if (!ws || ws.readyState !== WebSocket.OPEN || !normalized) return;
    ws.send(JSON.stringify({ type: 'chat:react', toPhone: normalized, messageId, emoji }));
  }, []);

  const sendChatRead = useCallback((toPhone: string, upToTimestamp: number) => {
    const ws = wsRef.current;
    const normalized = normalizePhoneNumber(toPhone);
    if (!ws || ws.readyState !== WebSocket.OPEN || !normalized) return;
    ws.send(JSON.stringify({ type: 'chat:read', toPhone: normalized, upToTimestamp }));
  }, []);

  const selfDigits = profile?.phone.replace(/\D/g, '') ?? '';
  const otherOnlineUsers = onlineUsers.filter((u) => u.phoneDigits !== selfDigits);

  return {
    connected,
    onlineUsers: otherOnlineUsers,
    devicePublicKeyJwk,
    typingByPhone,
    incomingInvite,
    outgoingRing,
    sendRingInvite,
    cancelOutgoingRing,
    acceptIncomingCall,
    declineIncomingCall,
    clearOutgoingRing,
    sendChatMessage,
    sendChatTyping,
    sendChatReaction,
    sendChatRead,
  };
}
