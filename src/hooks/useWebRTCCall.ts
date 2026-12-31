import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  clampRange,
  formatCameraLabel,
  getNextCameraDevice,
  resolveCallApiBaseUrl,
  resolveCallWebSocketUrl,
} from '../utils/callHelpers';
import type { CameraDeviceOption } from '../utils/callHelpers';
import type { CallMode } from '../types';

export interface CameraRangeCapability {
  min: number;
  max: number;
  step: number;
}

export interface CameraControlState {
  devices: CameraDeviceOption[];
  activeDeviceId: string | null;
  facingMode: 'user' | 'environment';
  zoomRange: CameraRangeCapability | null;
  zoomValue: number;
  isHardwareZoom: boolean;
  focusModes: string[];
  focusMode: string;
  focusDistanceRange: CameraRangeCapability;
  focusDistanceValue: number;
  isHardwareFocus: boolean;
  supportsTapFocus: boolean;
}

interface ExtendedCapabilities extends MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number };
  focusMode?: string[];
  focusDistance?: { min: number; max: number; step?: number };
  facingMode?: string[];
}

interface ExtendedSettings extends MediaTrackSettings {
  zoom?: number;
  focusMode?: string;
  focusDistance?: number;
}

type ExtendedConstraint = MediaTrackConstraintSet & {
  zoom?: number;
  focusMode?: string;
  focusDistance?: number;
  pointsOfInterest?: Array<{ x: number; y: number }>;
};

const DEFAULT_PREVIEW_ZOOM_RANGE: CameraRangeCapability = { min: 1, max: 3, step: 0.1 };
const DEFAULT_FOCUS_DISTANCE_RANGE: CameraRangeCapability = { min: 0, max: 1, step: 0.05 };

export interface RemoteParticipant {
  peerId: string;
  displayName: string;
  mode: CallMode;
  audioEnabled: boolean;
  videoEnabled: boolean;
  stream: MediaStream | null;
  connectionState: RTCPeerConnectionState;
}

export type SignalingStatus = 'connecting' | 'connected' | 'reconnecting' | 'error';

interface UseWebRTCCallOptions {
  roomId: string;
  mode: CallMode;
  displayName: string;
  onRemoteConnectedChange?: (connected: boolean) => void;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

function createPeerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `peer-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useWebRTCCall({
  roomId,
  mode,
  displayName,
  onRemoteConnectedChange,
}: UseWebRTCCallOptions) {
  const peerIdRef = useRef<string>(createPeerId());
  const wsRef = useRef<WebSocket | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const knownPeersRef = useRef<
    Map<string, { displayName: string; mode: CallMode; audioEnabled: boolean; videoEnabled: boolean }>
  >(new Map());
  const screenTrackRef = useRef<MediaStreamTrack | null>(null);
  const closedRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemoteParticipant[]>([]);
  const [signalingStatus, setSignalingStatus] = useState<SignalingStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [videoEnabled, setVideoEnabled] = useState(mode === 'video');
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [videoDevices, setVideoDevices] = useState<CameraDeviceOption[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [zoomRange, setZoomRange] = useState<CameraRangeCapability | null>(null);
  const [zoomValue, setZoomValue] = useState<number>(1);
  const [focusModes, setFocusModes] = useState<string[]>([]);
  const [focusMode, setFocusMode] = useState<string>('continuous');
  const [focusDistanceRange, setFocusDistanceRange] = useState<CameraRangeCapability | null>(null);
  const [focusDistanceValue, setFocusDistanceValue] = useState<number>(0);
  const [durationSec, setDurationSec] = useState(0);
  const [everConnected, setEverConnected] = useState(false);

  const audioEnabledRef = useRef(audioEnabled);
  const videoEnabledRef = useRef(videoEnabled);
  audioEnabledRef.current = audioEnabled;
  videoEnabledRef.current = videoEnabled;

  const inspectTrackCapabilities = useCallback((track: MediaStreamTrack | null) => {
    if (!track) {
      setZoomRange(null);
      setZoomValue(1);
      setFocusModes([]);
      setFocusMode('continuous');
      setFocusDistanceRange(null);
      setFocusDistanceValue(0);
      return;
    }

    const settings = (track.getSettings?.() ?? {}) as ExtendedSettings;
    if (settings.deviceId) {
      setActiveDeviceId(settings.deviceId);
    }
    if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
      setFacingMode(settings.facingMode);
    }

    const caps = (typeof track.getCapabilities === 'function'
      ? track.getCapabilities()
      : {}) as ExtendedCapabilities;

    if (caps.zoom && Number.isFinite(caps.zoom.min) && Number.isFinite(caps.zoom.max) && caps.zoom.max > caps.zoom.min) {
      const step = caps.zoom.step && caps.zoom.step > 0 ? caps.zoom.step : 0.1;
      setZoomRange({ min: caps.zoom.min, max: caps.zoom.max, step });
      setZoomValue(
        typeof settings.zoom === 'number'
          ? clampRange(settings.zoom, caps.zoom.min, caps.zoom.max, step)
          : caps.zoom.min
      );
    } else {
      setZoomRange(null);
      setZoomValue(1);
    }

    if (Array.isArray(caps.focusMode) && caps.focusMode.length > 0) {
      setFocusModes(caps.focusMode);
      setFocusMode(
        typeof settings.focusMode === 'string' && caps.focusMode.includes(settings.focusMode)
          ? settings.focusMode
          : caps.focusMode.includes('continuous')
          ? 'continuous'
          : caps.focusMode[0]
      );
    } else {
      setFocusModes([]);
      setFocusMode('continuous');
    }

    if (
      caps.focusDistance &&
      Number.isFinite(caps.focusDistance.min) &&
      Number.isFinite(caps.focusDistance.max) &&
      caps.focusDistance.max > caps.focusDistance.min
    ) {
      const step = caps.focusDistance.step && caps.focusDistance.step > 0 ? caps.focusDistance.step : 0.05;
      setFocusDistanceRange({
        min: caps.focusDistance.min,
        max: caps.focusDistance.max,
        step,
      });
      setFocusDistanceValue(
        typeof settings.focusDistance === 'number'
          ? clampRange(settings.focusDistance, caps.focusDistance.min, caps.focusDistance.max, step)
          : caps.focusDistance.min
      );
    } else {
      setFocusDistanceRange(null);
      setFocusDistanceValue(0);
    }
  }, []);

  const refreshVideoDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const cameras = all
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: formatCameraLabel(d.label, idx),
        }));
      setVideoDevices(cameras);
    } catch {
      // Ignore enumerateDevices errors on restricted browsers
    }
  }, []);

  const hasConnectedRemote = remotePeers.some(
    (p) => p.connectionState === 'connected' || Boolean(p.stream)
  );

  useEffect(() => {
    onRemoteConnectedChange?.(hasConnectedRemote);
    if (hasConnectedRemote) {
      setEverConnected(true);
    }
  }, [hasConnectedRemote, onRemoteConnectedChange]);

  // Call duration timer only runs while a remote peer is connected
  useEffect(() => {
    if (!hasConnectedRemote) return;
    const interval = window.setInterval(() => {
      setDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [hasConnectedRemote]);

  const sendSignal = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const closePeerConnection = useCallback((targetPeerId: string) => {
    const pc = peerConnectionsRef.current.get(targetPeerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      peerConnectionsRef.current.delete(targetPeerId);
    }
    pendingIceRef.current.delete(targetPeerId);
    setRemotePeers((prev) => prev.filter((p) => p.peerId !== targetPeerId));
  }, []);

  const ensurePeerConnection = useCallback(
    (peerInfo: {
      peerId: string;
      displayName: string;
      mode: CallMode;
      audioEnabled: boolean;
      videoEnabled: boolean;
    }): RTCPeerConnection => {
      const existing = peerConnectionsRef.current.get(peerInfo.peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peerConnectionsRef.current.set(peerInfo.peerId, pc);

      // Register remote placeholder state immediately
      setRemotePeers((prev) => {
        if (prev.some((p) => p.peerId === peerInfo.peerId)) return prev;
        return [
          ...prev,
          {
            peerId: peerInfo.peerId,
            displayName: peerInfo.displayName,
            mode: peerInfo.mode,
            audioEnabled: peerInfo.audioEnabled,
            videoEnabled: peerInfo.videoEnabled,
            stream: null,
            connectionState: pc.connectionState,
          },
        ];
      });

      const local = localStreamRef.current;
      if (local) {
        for (const track of local.getTracks()) {
          pc.addTrack(track, local);
        }
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendSignal({
            type: 'call:ice',
            targetPeerId: peerInfo.peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;
        setRemotePeers((prev) =>
          prev.map((p) => (p.peerId === peerInfo.peerId ? { ...p, stream } : p))
        );
      };

      pc.onconnectionstatechange = () => {
        setRemotePeers((prev) =>
          prev.map((p) =>
            p.peerId === peerInfo.peerId ? { ...p, connectionState: pc.connectionState } : p
          )
        );
      };

      return pc;
    },
    [sendSignal]
  );

  const flushPendingIce = useCallback(async (fromPeerId: string, pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.get(fromPeerId);
    if (!queue || queue.length === 0) return;
    pendingIceRef.current.delete(fromPeerId);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }, []);

  const createAndSendOffer = useCallback(
    async (pc: RTCPeerConnection, targetPeerId: string) => {
      try {
        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await pc.setLocalDescription(offer);
        sendSignal({
          type: 'call:offer',
          targetPeerId,
          sdp: offer,
        });
      } catch {
        setErrorMessage('Could not negotiate WebRTC offer.');
      }
    },
    [sendSignal]
  );

  const acquireLocalMedia = useCallback(
    async (wantVideo: boolean, desiredFacing: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMediaNotice('Camera and microphone APIs require HTTPS or localhost. You can still listen or share the call link.');
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
          video: wantVideo
            ? { facingMode: desiredFacing, width: { ideal: 1280 }, height: { ideal: 720 } }
            : false,
        });
        setMediaNotice(null);
        return stream;
      } catch {
        if (wantVideo) {
          // Try audio-only fallback cleanly
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setVideoEnabled(false);
            setMediaNotice('Camera unavailable or blocked — joined with audio only.');
            return audioOnly;
          } catch {
            setAudioEnabled(false);
            setVideoEnabled(false);
            setMediaNotice('Microphone/camera blocked or missing. Allow permissions to speak on this call.');
            return null;
          }
        }
        setAudioEnabled(false);
        setMediaNotice('Microphone blocked or missing. Allow permission to speak on this call.');
        return null;
      }
    },
    []
  );

  useEffect(() => {
    closedRef.current = false;
    const iceAbortController = new AbortController();

    const serverUrlOptions = {
      configuredUrl: import.meta.env.VITE_CALL_SERVER_URL,
      origin: typeof window !== 'undefined' ? window.location.origin : undefined,
      isNative: Capacitor.isNativePlatform(),
    };

    const connectSignaling = () => {
      if (closedRef.current) return;
      const wsUrl = resolveCallWebSocketUrl(serverUrlOptions);
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl);
      } catch {
        setSignalingStatus('error');
        setErrorMessage('Could not connect to call signaling server.');
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        if (closedRef.current) {
          ws.close();
          return;
        }
        setSignalingStatus('connected');
        setErrorMessage(null);
        sendSignal({
          type: 'call:join',
          roomId,
          peerId: peerIdRef.current,
          displayName,
          mode,
        });
        sendSignal({
          type: 'call:media-state',
          audioEnabled: audioEnabledRef.current,
          videoEnabled: videoEnabledRef.current,
          mode,
        });
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'call:error') {
          setErrorMessage(typeof msg.message === 'string' ? msg.message : 'Call signaling error.');
          return;
        }

        if (type === 'call:room-state') {
          const peers = Array.isArray(msg.peers)
            ? (msg.peers as Array<{
                peerId: string;
                displayName: string;
                mode: CallMode;
                audioEnabled: boolean;
                videoEnabled: boolean;
              }>)
            : [];
          for (const p of peers) {
            if (!p?.peerId) continue;
            const safePeer = {
              peerId: p.peerId,
              displayName: (typeof p.displayName === 'string' ? p.displayName.trim() : '') || 'Caller',
              mode: (p.mode === 'audio' ? 'audio' : 'video') as CallMode,
              audioEnabled: typeof p.audioEnabled === 'boolean' ? p.audioEnabled : true,
              videoEnabled: typeof p.videoEnabled === 'boolean' ? p.videoEnabled : p.mode !== 'audio',
            };
            knownPeersRef.current.set(safePeer.peerId, {
              displayName: safePeer.displayName,
              mode: safePeer.mode,
              audioEnabled: safePeer.audioEnabled,
              videoEnabled: safePeer.videoEnabled,
            });
            const pc = ensurePeerConnection(safePeer);
            await createAndSendOffer(pc, safePeer.peerId);
          }
          return;
        }

        if (type === 'call:peer-joined') {
          const rawPeer = msg.peer as
            | {
                peerId?: string;
                displayName?: string;
                mode?: CallMode;
                audioEnabled?: boolean;
                videoEnabled?: boolean;
              }
            | undefined;
          if (!rawPeer?.peerId || rawPeer.peerId === peerIdRef.current) return;
          const safePeer = {
            peerId: rawPeer.peerId,
            displayName: (typeof rawPeer.displayName === 'string' ? rawPeer.displayName.trim() : '') || 'Caller',
            mode: (rawPeer.mode === 'audio' ? 'audio' : 'video') as CallMode,
            audioEnabled: typeof rawPeer.audioEnabled === 'boolean' ? rawPeer.audioEnabled : true,
            videoEnabled:
              typeof rawPeer.videoEnabled === 'boolean' ? rawPeer.videoEnabled : rawPeer.mode !== 'audio',
          };
          knownPeersRef.current.set(safePeer.peerId, {
            displayName: safePeer.displayName,
            mode: safePeer.mode,
            audioEnabled: safePeer.audioEnabled,
            videoEnabled: safePeer.videoEnabled,
          });
          ensurePeerConnection(safePeer);
          return;
        }

        if (type === 'call:peer-left') {
          const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
          if (peerId) {
            knownPeersRef.current.delete(peerId);
            closePeerConnection(peerId);
          }
          return;
        }

        if (type === 'call:media-state') {
          const peerId = typeof msg.peerId === 'string' ? msg.peerId : '';
          const prevKnown = knownPeersRef.current.get(peerId);
          if (prevKnown) {
            knownPeersRef.current.set(peerId, {
              ...prevKnown,
              audioEnabled:
                typeof msg.audioEnabled === 'boolean' ? msg.audioEnabled : prevKnown.audioEnabled,
              videoEnabled:
                typeof msg.videoEnabled === 'boolean' ? msg.videoEnabled : prevKnown.videoEnabled,
              mode: msg.mode === 'audio' || msg.mode === 'video' ? msg.mode : prevKnown.mode,
            });
          }
          setRemotePeers((prev) =>
            prev.map((p) =>
              p.peerId === peerId
                ? {
                    ...p,
                    audioEnabled: typeof msg.audioEnabled === 'boolean' ? msg.audioEnabled : p.audioEnabled,
                    videoEnabled: typeof msg.videoEnabled === 'boolean' ? msg.videoEnabled : p.videoEnabled,
                    mode: msg.mode === 'audio' || msg.mode === 'video' ? msg.mode : p.mode,
                  }
                : p
            )
          );
          return;
        }

        if (type === 'call:offer') {
          const fromPeerId = typeof msg.fromPeerId === 'string' ? msg.fromPeerId : '';
          const sdp = msg.sdp as RTCSessionDescriptionInit;
          if (!fromPeerId || !sdp) return;
          const serverPeer =
            msg.fromPeer && typeof msg.fromPeer === 'object'
              ? (msg.fromPeer as Record<string, unknown>)
              : null;
          const known = knownPeersRef.current.get(fromPeerId);
          const resolvedDisplayName =
            (typeof serverPeer?.displayName === 'string' ? serverPeer.displayName.trim() : '') ||
            known?.displayName ||
            'Caller';
          const resolvedMode: CallMode =
            serverPeer?.mode === 'audio' || serverPeer?.mode === 'video'
              ? serverPeer.mode
              : known?.mode ?? mode;
          const resolvedAudioEnabled =
            typeof serverPeer?.audioEnabled === 'boolean'
              ? serverPeer.audioEnabled
              : known?.audioEnabled ?? true;
          const resolvedVideoEnabled =
            typeof serverPeer?.videoEnabled === 'boolean'
              ? serverPeer.videoEnabled
              : known?.videoEnabled ?? resolvedMode === 'video';
          knownPeersRef.current.set(fromPeerId, {
            displayName: resolvedDisplayName,
            mode: resolvedMode,
            audioEnabled: resolvedAudioEnabled,
            videoEnabled: resolvedVideoEnabled,
          });
          const pc = ensurePeerConnection({
            peerId: fromPeerId,
            displayName: resolvedDisplayName,
            mode: resolvedMode,
            audioEnabled: resolvedAudioEnabled,
            videoEnabled: resolvedVideoEnabled,
          });
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingIce(fromPeerId, pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal({
              type: 'call:answer',
              targetPeerId: fromPeerId,
              sdp: answer,
            });
          } catch {
            setErrorMessage('Could not accept incoming call offer.');
          }
          return;
        }

        if (type === 'call:answer') {
          const fromPeerId = typeof msg.fromPeerId === 'string' ? msg.fromPeerId : '';
          const sdp = msg.sdp as RTCSessionDescriptionInit;
          const pc = peerConnectionsRef.current.get(fromPeerId);
          if (!pc || !sdp) return;
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(sdp));
            await flushPendingIce(fromPeerId, pc);
          } catch {
            // Ignore race if connection closed
          }
          return;
        }

        if (type === 'call:ice') {
          const fromPeerId = typeof msg.fromPeerId === 'string' ? msg.fromPeerId : '';
          const candidate = msg.candidate as RTCIceCandidateInit;
          if (!fromPeerId || !candidate) return;
          const pc = peerConnectionsRef.current.get(fromPeerId);
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch {
              // Ignore stale ICE
            }
          } else {
            const list = pendingIceRef.current.get(fromPeerId) ?? [];
            list.push(candidate);
            pendingIceRef.current.set(fromPeerId, list);
          }
        }
      };

      ws.onclose = () => {
        if (closedRef.current) return;
        setSignalingStatus('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connectSignaling, 2000);
      };

      ws.onerror = () => {
        if (closedRef.current) return;
        setSignalingStatus('error');
      };
    };

    const boot = async () => {
      const iceTimeout = window.setTimeout(() => iceAbortController.abort(), 5000);
      try {
        const apiBase = resolveCallApiBaseUrl(serverUrlOptions);
        const res = await fetch(`${apiBase}/api/calls/ice-config`, {
          signal: iceAbortController.signal,
        });
        if (!res.ok) {
          console.warn(`ICE config request returned HTTP ${res.status}; using default STUN servers.`);
        } else {
          const data = (await res.json()) as { iceServers?: unknown };
          const validServers = Array.isArray(data?.iceServers)
            ? data.iceServers.filter((entry): entry is RTCIceServer => {
                if (!entry || typeof entry !== 'object') return false;
                const urls = (entry as { urls?: unknown }).urls;
                if (typeof urls === 'string') return urls.trim().length > 0;
                if (Array.isArray(urls)) {
                  return urls.some((u) => typeof u === 'string' && u.trim().length > 0);
                }
                return false;
              })
            : [];
          if (validServers.length > 0) {
            iceServersRef.current = validServers;
          } else {
            console.warn('ICE config response contained no valid servers; using default STUN servers.');
          }
        }
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) {
          console.warn('Failed to fetch ICE config; using default STUN servers.', err);
        }
      } finally {
        window.clearTimeout(iceTimeout);
      }

      const stream = await acquireLocalMedia(mode === 'video', 'user');
      if (closedRef.current) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (stream) {
        localStreamRef.current = stream;
        setLocalStream(stream);
        inspectTrackCapabilities(stream.getVideoTracks()[0] ?? null);
        void refreshVideoDevices();
      }

      connectSignaling();
    };

    void boot();

    return () => {
      closedRef.current = true;
      iceAbortController.abort();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'call:leave', roomId }));
      }
      ws?.close();
      wsRef.current = null;

      screenTrackRef.current?.stop();
      screenTrackRef.current = null;

      for (const pc of peerConnectionsRef.current.values()) {
        pc.close();
      }
      peerConnectionsRef.current.clear();
      pendingIceRef.current.clear();
      knownPeersRef.current.clear();

      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
  }, [roomId, mode, displayName, acquireLocalMedia, closePeerConnection, createAndSendOffer, ensurePeerConnection, flushPendingIce, inspectTrackCapabilities, refreshVideoDevices, sendSignal]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return;
    const handler = () => {
      void refreshVideoDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', handler);
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler);
  }, [refreshVideoDevices]);

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const next = !audioEnabledRef.current;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setAudioEnabled(next);
    sendSignal({ type: 'call:media-state', audioEnabled: next, videoEnabled: videoEnabledRef.current });
  }, [sendSignal]);

  const toggleVideo = useCallback(async () => {
    const stream = localStreamRef.current;
    const existingVideoTracks = stream?.getVideoTracks() ?? [];

    if (existingVideoTracks.length > 0) {
      const next = !videoEnabledRef.current;
      existingVideoTracks.forEach((t) => {
        t.enabled = next;
      });
      setVideoEnabled(next);
      sendSignal({
        type: 'call:media-state',
        audioEnabled: audioEnabledRef.current,
        videoEnabled: next,
        mode: next ? 'video' : 'audio',
      });
      return;
    }

    // Upgrade audio-only call to video dynamically
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const newVideoTrack = camStream.getVideoTracks()[0];
        if (!newVideoTrack) return;

        let targetStream = stream;
        if (!targetStream) {
          targetStream = new MediaStream();
          localStreamRef.current = targetStream;
        }
        targetStream.addTrack(newVideoTrack);
        setLocalStream(new MediaStream(targetStream.getTracks()));
        setVideoEnabled(true);
        setMediaNotice(null);
        inspectTrackCapabilities(newVideoTrack);
        void refreshVideoDevices();

        for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
          pc.addTrack(newVideoTrack, targetStream);
          await createAndSendOffer(pc, peerId);
        }
        sendSignal({
          type: 'call:media-state',
          audioEnabled: audioEnabledRef.current,
          videoEnabled: true,
          mode: 'video',
        });
      } catch {
        setMediaNotice('Camera permission blocked or no camera detected.');
      }
    }
  }, [createAndSendOffer, facingMode, inspectTrackCapabilities, refreshVideoDevices, sendSignal]);

  const applyNewVideoTrack = useCallback(
    async (newTrack: MediaStreamTrack) => {
      let targetStream = localStreamRef.current;
      if (!targetStream) {
        targetStream = new MediaStream();
        localStreamRef.current = targetStream;
      }
      const oldTracks = targetStream.getVideoTracks();
      for (const pc of peerConnectionsRef.current.values()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) await sender.replaceTrack(newTrack);
      }
      oldTracks.forEach((t) => {
        targetStream?.removeTrack(t);
        t.stop();
      });
      targetStream.addTrack(newTrack);
      setLocalStream(new MediaStream(targetStream.getTracks()));
      setVideoEnabled(true);
      inspectTrackCapabilities(newTrack);
      void refreshVideoDevices();
      sendSignal({
        type: 'call:media-state',
        audioEnabled: audioEnabledRef.current,
        videoEnabled: true,
        mode: 'video',
      });
    },
    [inspectTrackCapabilities, refreshVideoDevices, sendSignal]
  );

  const selectCamera = useCallback(
    async (deviceId: string) => {
      if (!navigator.mediaDevices?.getUserMedia || !deviceId) return;
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        const newTrack = camStream.getVideoTracks()[0];
        if (!newTrack) return;
        setActiveDeviceId(deviceId);
        await applyNewVideoTrack(newTrack);
        setMediaNotice(null);
      } catch {
        setMediaNotice('Could not switch to the selected camera.');
      }
    },
    [applyNewVideoTrack]
  );

  const switchCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || !localStreamRef.current) return;

    // Prefer exact deviceId cycling when multiple cameras are available (supports ultra-wide / telephoto / USB cams)
    if (videoDevices.length > 1) {
      const nextCam = getNextCameraDevice(videoDevices, activeDeviceId);
      if (nextCam && nextCam.deviceId !== activeDeviceId) {
        await selectCamera(nextCam.deviceId);
        return;
      }
    }

    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newTrack = camStream.getVideoTracks()[0];
      if (!newTrack) return;
      await applyNewVideoTrack(newTrack);
      setFacingMode(nextFacing);
      setMediaNotice(null);
    } catch {
      setMediaNotice('Only one camera is available on this device.');
    }
  }, [activeDeviceId, applyNewVideoTrack, facingMode, selectCamera, videoDevices]);

  const setCameraZoom = useCallback(
    async (value: number) => {
      const activeRange = zoomRange ?? DEFAULT_PREVIEW_ZOOM_RANGE;
      const clamped = clampRange(value, activeRange.min, activeRange.max, activeRange.step);
      setZoomValue(clamped);

      const track = localStreamRef.current?.getVideoTracks()[0];
      if (track && zoomRange && typeof track.applyConstraints === 'function') {
        try {
          const constraint: ExtendedConstraint = { zoom: clamped };
          await track.applyConstraints({ advanced: [constraint] });
        } catch {
          // Device rejected zoom constraint; keep UI aligned safely
        }
      }
    },
    [zoomRange]
  );

  const setCameraFocusMode = useCallback(
    async (nextMode: string) => {
      setFocusMode(nextMode);
      const track = localStreamRef.current?.getVideoTracks()[0];
      if (!track || !focusModes.includes(nextMode) || typeof track.applyConstraints !== 'function') {
        return;
      }
      try {
        const constraint: ExtendedConstraint = { focusMode: nextMode };
        await track.applyConstraints({ advanced: [constraint] });
      } catch {
        // Focus mode rejected by hardware
      }
    },
    [focusModes]
  );

  const setCameraFocusDistance = useCallback(
    async (distance: number) => {
      const activeRange = focusDistanceRange ?? DEFAULT_FOCUS_DISTANCE_RANGE;
      const clamped = clampRange(distance, activeRange.min, activeRange.max, activeRange.step);
      setFocusDistanceValue(clamped);
      setFocusMode('manual');
      const track = localStreamRef.current?.getVideoTracks()[0];
      if (!track || typeof track.applyConstraints !== 'function') return;
      try {
        const constraint: ExtendedConstraint = {
          ...(focusModes.includes('manual') ? { focusMode: 'manual' } : {}),
          ...(focusDistanceRange ? { focusDistance: clamped } : { pointsOfInterest: [{ x: clamped, y: 0.5 }] }),
        };
        await track.applyConstraints({ advanced: [constraint] });
      } catch {
        // Hardware rejected manual focus distance
      }
    },
    [focusDistanceRange, focusModes]
  );

  const triggerTapFocus = useCallback(
    async (normalizedX: number, normalizedY: number): Promise<boolean> => {
      const track = localStreamRef.current?.getVideoTracks()[0];
      if (!track || typeof track.applyConstraints !== 'function') return false;
      const x = clampRange(normalizedX, 0, 1, 0.01);
      const y = clampRange(normalizedY, 0, 1, 0.01);
      try {
        const constraint: ExtendedConstraint = {
          pointsOfInterest: [{ x, y }],
          ...(focusModes.includes('single-shot')
            ? { focusMode: 'single-shot' }
            : focusModes.includes('continuous')
            ? { focusMode: 'continuous' }
            : {}),
        };
        await track.applyConstraints({ advanced: [constraint] });
        return true;
      } catch {
        return false;
      }
    },
    [focusModes]
  );

  const toggleScreenShare = useCallback(async () => {
    if (isScreenSharing) {
      screenTrackRef.current?.stop();
      screenTrackRef.current = null;
      setIsScreenSharing(false);
      // Restore camera track if available
      if (navigator.mediaDevices?.getUserMedia && videoEnabledRef.current) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
          const camTrack = camStream.getVideoTracks()[0];
          if (camTrack && localStreamRef.current) {
            for (const pc of peerConnectionsRef.current.values()) {
              const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
              if (sender) await sender.replaceTrack(camTrack);
            }
            localStreamRef.current.getVideoTracks().forEach((t) => {
              localStreamRef.current?.removeTrack(t);
              t.stop();
            });
            localStreamRef.current.addTrack(camTrack);
            setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
          }
        } catch {
          // Camera unavailable
        }
      }
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setMediaNotice('Screen sharing is not supported in this browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenTrackRef.current = screenTrack;
      setIsScreenSharing(true);

      let targetStream = localStreamRef.current;
      if (!targetStream) {
        targetStream = new MediaStream();
        localStreamRef.current = targetStream;
      }

      for (const [peerId, pc] of peerConnectionsRef.current.entries()) {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, targetStream);
          await createAndSendOffer(pc, peerId);
        }
      }

      screenTrack.onended = () => {
        setIsScreenSharing(false);
        screenTrackRef.current = null;
      };
    } catch {
      // User cancelled screen share prompt
    }
  }, [createAndSendOffer, facingMode, isScreenSharing]);

  const cameraControls: CameraControlState = {
    devices: videoDevices,
    activeDeviceId,
    facingMode,
    zoomRange: zoomRange ?? DEFAULT_PREVIEW_ZOOM_RANGE,
    zoomValue,
    isHardwareZoom: zoomRange !== null,
    focusModes,
    focusMode,
    focusDistanceRange: focusDistanceRange ?? DEFAULT_FOCUS_DISTANCE_RANGE,
    focusDistanceValue,
    isHardwareFocus: focusDistanceRange !== null,
    supportsTapFocus: focusModes.includes('single-shot') || focusModes.includes('continuous'),
  };

  return {
    localStream,
    remotePeers,
    signalingStatus,
    errorMessage,
    mediaNotice,
    audioEnabled,
    videoEnabled,
    isScreenSharing,
    hasConnectedRemote,
    everConnected,
    durationSec,
    cameraControls,
    toggleAudio,
    toggleVideo,
    switchCamera,
    selectCamera,
    setCameraZoom,
    setCameraFocusMode,
    setCameraFocusDistance,
    triggerTapFocus,
    toggleScreenShare,
  };
}
