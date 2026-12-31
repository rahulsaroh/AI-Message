import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  Copy,
  Disc,
  Download,
  Eye,
  EyeOff,
  Focus,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Pause,
  PhoneOff,
  Play,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Square,
  Users,
  Video,
  VideoOff,
  X,
  ZoomIn,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { useWebRTCCall } from '../hooks/useWebRTCCall';
import type { RemoteParticipant } from '../hooks/useWebRTCCall';
import { useCallRecorder } from '../hooks/useCallRecorder';
import { buildCallInviteUrl, formatCallDuration } from '../utils/callHelpers';
import type { RecordingTarget } from '../utils/callRecordingHelpers';
import type { CallSessionTarget } from '../types';

interface CallModalProps {
  session: CallSessionTarget;
  displayName: string;
  ringStatusText?: string | null;
  onEnd: (summary: { durationSec: number; connected: boolean }) => void;
}

type OpenPanel = 'none' | 'invite' | 'camera' | 'record';

function RemoteVideoTile({
  peer,
  fullscreen,
}: {
  peer: RemoteParticipant;
  fullscreen: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !peer.stream) return;
    el.srcObject = peer.stream;
  }, [peer.stream]);

  const showVideo = Boolean(
    peer.stream && peer.videoEnabled && peer.stream.getVideoTracks().length > 0
  );

  const safeName = (typeof peer.displayName === 'string' ? peer.displayName.trim() : '') || 'Caller';

  return (
    <div
      className={`relative overflow-hidden bg-slate-800 flex items-center justify-center h-full w-full ${
        fullscreen ? 'rounded-none border-0' : 'rounded-2xl border border-slate-700/80 min-h-[240px]'
      }`}
    >
      {peer.stream && (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`w-full h-full object-cover ${showVideo ? 'block' : 'hidden'}`}
        />
      )}

      {!showVideo && (
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <div className="h-20 w-20 rounded-full bg-slate-700 text-slate-100 flex items-center justify-center text-2xl font-bold">
            {safeName.slice(0, 2).toUpperCase()}
          </div>
          <div>
            <div className="text-base font-semibold text-white">{safeName}</div>
            <div className="text-xs text-slate-300 mt-0.5">
              {peer.stream ? 'Audio connected' : 'Connecting...'}
            </div>
          </div>
        </div>
      )}

      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-md bg-slate-950/75 text-white text-xs font-medium flex items-center gap-1.5">
        <span>{safeName}</span>
        {!peer.audioEnabled && <MicOff className="h-3 w-3 text-rose-300" aria-label="Muted" />}
      </div>
    </div>
  );
}

const RECORD_TARGET_LABELS: Record<RecordingTarget, string> = {
  remote: 'Their video',
  local: 'My video',
  both: 'Both cameras',
};

export function CallModal({ session, displayName, ringStatusText, onEnd }: CallModalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const focusTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const [openPanel, setOpenPanel] = useState<OpenPanel>('none');
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showSelfPreview, setShowSelfPreview] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [focusReticle, setFocusReticle] = useState<{ x: number; y: number } | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const call = useWebRTCCall({
    roomId: session.roomId,
    mode: session.mode,
    displayName,
  });

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setActionNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const primaryRemotePeer = call.remotePeers[0] ?? null;
  const isMirrored = !call.isScreenSharing && call.cameraControls.facingMode === 'user';
  const previewScale =
    !call.cameraControls.isHardwareZoom && !call.isScreenSharing
      ? call.cameraControls.zoomValue
      : 1;

  const safePeerName =
    (typeof session.peerName === 'string' ? session.peerName.trim() : '') ||
    (typeof session.peerPhone === 'string' ? session.peerPhone.trim() : '') ||
    'Caller';

  const recorder = useCallRecorder({
    peerName: safePeerName,
    localStream: call.localStream,
    remoteStream: primaryRemotePeer?.stream ?? null,
    localZoom: previewScale,
    localMirrored: isMirrored,
    onNotice: showNotice,
  });

  const inviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
    return buildCallInviteUrl(session.roomId, session.mode, origin);
  }, [session.roomId, session.mode]);

  useEffect(() => {
    const el = localVideoRef.current;
    if (!el || !call.localStream) return;
    el.srcObject = call.localStream;
  }, [call.localStream, call.videoEnabled, call.isScreenSharing, showSelfPreview]);

  useEffect(() => {
    if (openPanel !== 'invite') return;
    let active = true;
    QRCode.toDataURL(inviteUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // Ignore QR generation error
      });
    return () => {
      active = false;
    };
  }, [openPanel, inviteUrl]);

  useEffect(() => {
    const onFsChange = () => {
      const fsActive = Boolean(document.fullscreenElement);
      setIsFullscreen(fsActive);
      if (!fsActive) setChromeVisible(true);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const toggleFullscreen = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    setChromeVisible(true);
    if (next) {
      setOpenPanel('none');
      try {
        await containerRef.current?.requestFullscreen?.();
      } catch {
        // Keep CSS immersive fullscreen active even if browser blocks native fullscreen
      }
    } else if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore exit fullscreen errors
      }
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      // Clipboard fallback
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleHangUp = () => {
    if (recorder.isRecording) {
      recorder.stopRecording();
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onEnd({ durationSec: call.durationSec, connected: call.everConnected });
  };

  const handleLocalPreviewTap = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (call.isScreenSharing) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    const yPct = ((e.clientY - rect.top) / rect.height) * 100;
    setFocusReticle({ x: xPct, y: yPct });
    if (focusTimerRef.current !== null) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => setFocusReticle(null), 1100);

    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    await call.triggerTapFocus(nx, ny);
  };

  const togglePanel = (panel: OpenPanel) => {
    setOpenPanel((prev) => (prev === panel ? 'none' : panel));
  };

  const handleStartRecord = (target: RecordingTarget) => {
    const started = recorder.startRecording(target);
    if (started) {
      setOpenPanel('none');
      showNotice(`Recording ${RECORD_TARGET_LABELS[target].toLowerCase()}`);
    }
  };

  const statusText = call.hasConnectedRemote
    ? formatCallDuration(call.durationSec)
    : ringStatusText
    ? ringStatusText
    : call.signalingStatus === 'reconnecting'
    ? 'Reconnecting signaling...'
    : call.signalingStatus === 'error'
    ? 'Signaling unavailable'
    : 'Waiting for participant to join';

  const hasLocalVideo = Boolean(
    call.localStream &&
      (call.videoEnabled || call.isScreenSharing) &&
      call.localStream.getVideoTracks().length > 0
  );

  const hasRemoteMedia = Boolean(primaryRemotePeer?.stream);
  const hasLocalMedia = Boolean(call.localStream && call.localStream.getTracks().length > 0);
  const zoomRange = call.cameraControls.zoomRange ?? { min: 1, max: 3, step: 0.1 };
  const bannerNotice = actionNotice || call.errorMessage || call.mediaNotice;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${session.mode === 'video' ? 'Video' : 'Audio'} call with ${safePeerName}`}
    >
      {/* Top Call Bar */}
      <div
        className={`h-16 px-4 sm:px-6 border-b border-slate-800/90 flex items-center justify-between gap-3 shrink-0 transition-opacity ${
          isFullscreen
            ? `absolute top-0 inset-x-0 z-30 bg-slate-950/75 backdrop-blur-sm border-b-0 ${
                chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`
            : ''
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-white truncate">
            <span className="truncate">{safePeerName}</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="text-xs font-medium text-slate-300 whitespace-nowrap">
              {session.mode === 'video' ? 'Video call' : 'Audio call'}
            </span>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5 truncate">
            {statusText}
            <span className="mx-1.5 text-slate-600" aria-hidden="true">/</span>
            <span>Room {session.roomId}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {recorder.isRecording && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-600/20 border border-rose-500/50 text-rose-200 text-xs font-mono tabular-nums">
              <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
              <span>{recorder.isPaused ? 'Paused' : 'REC'}</span>
              <span>{formatCallDuration(recorder.elapsedSec)}</span>
              <button
                type="button"
                onClick={recorder.togglePauseRecording}
                aria-label={recorder.isPaused ? 'Resume recording' : 'Pause recording'}
                className="ml-1 p-0.5 rounded hover:bg-rose-500/30 cursor-pointer"
              >
                {recorder.isPaused ? (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={recorder.stopRecording}
                aria-label="Stop recording"
                className="p-0.5 rounded hover:bg-rose-500/30 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
            title={isFullscreen ? 'Exit full screen' : 'Full screen'}
            className="h-8 w-8 flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => togglePanel('invite')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Invite link</span>
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div
        onClick={() => {
          if (isFullscreen) setChromeVisible((v) => !v);
        }}
        className={`relative flex-1 min-h-0 flex flex-col items-center justify-center gap-4 overflow-hidden ${
          isFullscreen ? 'p-0' : 'p-4 sm:p-6'
        }`}
      >
        {bannerNotice && !isFullscreen && (
          <div className="max-w-lg w-full px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 text-center z-10">
            {bannerNotice}
          </div>
        )}

        {call.remotePeers.length > 0 ? (
          <div
            className={`w-full h-full grid ${
              isFullscreen ? 'max-w-none gap-0' : 'max-w-6xl gap-4'
            } ${
              call.remotePeers.length === 1
                ? 'grid-cols-1'
                : call.remotePeers.length === 2
                ? 'grid-cols-1 md:grid-cols-2'
                : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {call.remotePeers.map((peer) => (
              <RemoteVideoTile key={peer.peerId} peer={peer} fullscreen={isFullscreen} />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center max-w-md space-y-5 px-4">
            <Avatar name={safePeerName} category="friends" src={session.avatarUrl} size="lg" />
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white">{safePeerName}</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Share the call link or QR code with another device or browser tab to start a live peer-to-peer {session.mode} call.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCopyInvite();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-teal-700 hover:bg-teal-600 text-white transition-colors cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copied ? 'Copied link' : 'Copy call link'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenPanel('invite');
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer"
              >
                Show QR code
              </button>
            </div>
          </div>
        )}

        {/* Local Self Preview (tap anywhere on preview to focus) */}
        {hasLocalVideo && showSelfPreview && (
          <div
            onClick={(e) => {
              e.stopPropagation();
              void handleLocalPreviewTap(e);
            }}
            title={call.isScreenSharing ? 'Your screen' : 'Tap to focus your camera'}
            className={`absolute right-4 sm:right-5 w-36 sm:w-52 aspect-video rounded-xl overflow-hidden bg-slate-900 border border-slate-700 shadow-xl z-10 ${
              isFullscreen ? 'bottom-24' : 'bottom-5'
            } ${call.isScreenSharing ? '' : 'cursor-crosshair'}`}
          >
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover transition-transform duration-150"
              style={{
                transform: `${isMirrored ? 'scaleX(-1) ' : ''}scale(${previewScale})`,
              }}
            />

            {focusReticle && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-9 w-9 rounded-full border-2 border-teal-400"
                style={{ left: `${focusReticle.x}%`, top: `${focusReticle.y}%` }}
              />
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowSelfPreview(false);
              }}
              aria-label="Hide my camera preview"
              title="Hide my camera preview"
              className="absolute top-1.5 right-1.5 h-6 w-6 rounded-md bg-slate-950/75 hover:bg-slate-900 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <div className="absolute bottom-1.5 left-2 flex items-center gap-1.5 text-[10px] font-medium text-white bg-slate-950/70 px-1.5 py-0.5 rounded">
              <span>{call.isScreenSharing ? 'Your screen' : 'You'}</span>
              {!call.isScreenSharing && call.cameraControls.zoomValue > 1.01 && (
                <span className="font-mono tabular-nums text-teal-300">
                  {call.cameraControls.zoomValue.toFixed(1)}×
                </span>
              )}
            </div>
          </div>
        )}

        {/* Invite & QR Popover */}
        {openPanel === 'invite' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-4 right-4 sm:right-6 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-white text-slate-900 border border-slate-200 shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Join from another device</h3>
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="Close invite panel"
                className="h-7 w-7 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {qrDataUrl && (
              <div className="flex justify-center bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                <img
                  src={qrDataUrl}
                  alt={`QR code to join call room ${session.roomId}`}
                  className="h-36 w-36"
                />
              </div>
            )}
            <div className="text-[11px] font-mono text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 break-all">
              {inviteUrl}
            </div>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 cursor-pointer"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copied ? 'Link copied' : 'Copy invite link'}
            </button>
          </div>
        )}

        {/* Camera Lens, Zoom & Focus Popover */}
        {openPanel === 'camera' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-slate-900 text-white border border-slate-700 shadow-2xl p-4 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Camera className="h-4 w-4 text-teal-400" aria-hidden="true" />
                <span>Camera, focus & zoom</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="Close camera settings"
                className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Camera / Lens Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span className="font-medium">Camera lens</span>
                <button
                  type="button"
                  onClick={() => void call.switchCamera()}
                  className="text-teal-400 hover:text-teal-300 font-medium cursor-pointer"
                >
                  Flip next
                </button>
              </div>
              {call.cameraControls.devices.length > 0 ? (
                <div className="space-y-1 max-h-28 overflow-y-auto slim-scroll">
                  {call.cameraControls.devices.map((cam) => {
                    const active = cam.deviceId === call.cameraControls.activeDeviceId;
                    return (
                      <button
                        key={cam.deviceId}
                        type="button"
                        onClick={() => void call.selectCamera(cam.deviceId)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          active
                            ? 'bg-teal-700/30 border border-teal-500/60 text-white font-semibold'
                            : 'bg-slate-800 border border-slate-700/60 text-slate-200 hover:bg-slate-700'
                        }`}
                      >
                        <span className="truncate">{cam.label}</span>
                        {active && <Check className="h-3.5 w-3.5 text-teal-400 shrink-0" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Flip toggles between front and rear lenses on phones with camera access enabled.
                </p>
              )}
            </div>

            {/* Zoom Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="call-zoom-slider" className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
                  <ZoomIn className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                  <span>Zoom</span>
                  <span className="text-[10px] text-slate-400">
                    ({call.cameraControls.isHardwareZoom ? 'Hardware' : 'Preview & recording'})
                  </span>
                </label>
                <span className="font-mono tabular-nums text-white font-semibold">
                  {call.cameraControls.zoomValue.toFixed(1)}×
                </span>
              </div>
              <input
                id="call-zoom-slider"
                type="range"
                min={zoomRange.min}
                max={zoomRange.max}
                step={zoomRange.step}
                value={call.cameraControls.zoomValue}
                onChange={(e) => void call.setCameraZoom(Number(e.target.value))}
                className="w-full accent-teal-500 cursor-pointer"
              />
            </div>

            {/* Focus Control */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <label htmlFor="call-focus-slider" className="inline-flex items-center gap-1.5 font-medium">
                  <Focus className="h-3.5 w-3.5 text-teal-400" aria-hidden="true" />
                  <span>Focus</span>
                  <span className="text-[10px] text-slate-400">
                    ({call.cameraControls.isHardwareFocus ? 'Hardware' : 'Lens slider'})
                  </span>
                </label>
                <div className="inline-flex rounded-md bg-slate-800 p-0.5 border border-slate-700">
                  {(['continuous', 'manual'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => void call.setCameraFocusMode(m)}
                      aria-pressed={call.cameraControls.focusMode === m}
                      className={`px-2 py-0.5 text-[11px] rounded font-medium cursor-pointer ${
                        call.cameraControls.focusMode === m
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {m === 'continuous' ? 'Auto' : 'Manual'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <input
                  id="call-focus-slider"
                  type="range"
                  min={call.cameraControls.focusDistanceRange.min}
                  max={call.cameraControls.focusDistanceRange.max}
                  step={call.cameraControls.focusDistanceRange.step}
                  value={call.cameraControls.focusDistanceValue}
                  onChange={(e) => void call.setCameraFocusDistance(Number(e.target.value))}
                  aria-label="Focus distance"
                  className="w-full accent-teal-500 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Near</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {call.cameraControls.focusMode === 'continuous'
                      ? 'Auto'
                      : call.cameraControls.focusDistanceValue.toFixed(2)}
                  </span>
                  <span>Far</span>
                </div>
                <p className="text-[10px] text-slate-400 leading-snug">
                  {call.cameraControls.isHardwareFocus
                    ? 'Drag slider for manual focus, or tap your camera preview to focus on a spot.'
                    : 'Drag slider or tap your preview to focus. Full manual lens distance applies on supported phone cameras.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Call Video Recording Popover */}
        {openPanel === 'record' && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-xl bg-slate-900 text-white border border-slate-700 shadow-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Disc className="h-4 w-4 text-rose-400" aria-hidden="true" />
                <span>Record video call</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="Close recording menu"
                className="h-7 w-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {!recorder.isSupported ? (
              <p className="text-xs text-rose-300">
                Video recording is not supported in this browser. Try Chrome, Edge, or Safari 14+.
              </p>
            ) : (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!hasRemoteMedia}
                  onClick={() => handleStartRecord('remote')}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">Record their video</div>
                    <div className="text-[11px] text-slate-400">
                      {hasRemoteMedia ? `${safePeerName} camera + call audio` : 'Available once they join'}
                    </div>
                  </div>
                  <Video className="h-4 w-4 text-teal-400 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={!hasLocalMedia}
                  onClick={() => handleStartRecord('local')}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">Record my video</div>
                    <div className="text-[11px] text-slate-400">
                      {hasLocalMedia ? 'Your camera + microphone' : 'Allow camera or mic first'}
                    </div>
                  </div>
                  <Camera className="h-4 w-4 text-teal-400 shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  disabled={!hasRemoteMedia && !hasLocalMedia}
                  onClick={() => handleStartRecord('both')}
                  className="w-full px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-45 disabled:cursor-not-allowed border border-slate-700 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white">Record both (side by side)</div>
                    <div className="text-[11px] text-slate-400">
                      {hasRemoteMedia || hasLocalMedia
                        ? 'Split-screen video + mixed audio'
                        : 'Requires at least one active stream'}
                    </div>
                  </div>
                  <Users className="h-4 w-4 text-teal-400 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}

            {recorder.lastRecording && (
              <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="text-slate-200 font-medium truncate">
                    Last: {RECORD_TARGET_LABELS[recorder.lastRecording.target]}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    {formatCallDuration(recorder.lastRecording.durationSec)}
                  </div>
                </div>
                <a
                  href={recorder.lastRecording.downloadUrl}
                  download={recorder.lastRecording.filename}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-semibold shrink-0"
                >
                  <Download className="h-3 w-3" aria-hidden="true" />
                  Save
                </a>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Call Controls */}
      <div
        className={`border-t border-slate-800 bg-slate-900 px-3 sm:px-4 py-3.5 flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 shrink-0 transition-opacity ${
          isFullscreen
            ? `absolute bottom-0 inset-x-0 z-30 bg-slate-950/80 backdrop-blur-sm border-t-0 ${
                chromeVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`
            : ''
        }`}
      >
        <button
          type="button"
          onClick={call.toggleAudio}
          aria-label={call.audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
          aria-pressed={!call.audioEnabled}
          className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            call.audioEnabled
              ? 'bg-slate-800 text-white hover:bg-slate-700'
              : 'bg-rose-600 text-white hover:bg-rose-700'
          }`}
        >
          {call.audioEnabled ? (
            <Mic className="h-5 w-5" aria-hidden="true" />
          ) : (
            <MicOff className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void call.toggleVideo()}
          aria-label={call.videoEnabled ? 'Turn camera off' : 'Turn camera on'}
          aria-pressed={!call.videoEnabled}
          className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            call.videoEnabled
              ? 'bg-slate-800 text-white hover:bg-slate-700'
              : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
          }`}
        >
          {call.videoEnabled ? (
            <Video className="h-5 w-5" aria-hidden="true" />
          ) : (
            <VideoOff className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void call.switchCamera()}
          aria-label="Flip camera"
          title="Flip camera"
          className="h-11 w-11 rounded-full bg-slate-800 text-white hover:bg-slate-700 flex items-center justify-center transition-colors cursor-pointer"
        >
          <RefreshCw className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => togglePanel('camera')}
          aria-label="Camera, focus and zoom settings"
          aria-expanded={openPanel === 'camera'}
          title="Camera, focus & zoom"
          className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            openPanel === 'camera'
              ? 'bg-teal-700 text-white'
              : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setShowSelfPreview((v) => !v)}
          aria-label={showSelfPreview ? 'Hide my camera' : 'Show my camera'}
          aria-pressed={!showSelfPreview}
          title={showSelfPreview ? 'Hide my camera preview' : 'Show my camera preview'}
          className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            !showSelfPreview
              ? 'bg-teal-700 text-white'
              : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          {showSelfPreview ? (
            <EyeOff className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Eye className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            if (recorder.isRecording) {
              recorder.stopRecording();
            } else {
              togglePanel('record');
            }
          }}
          aria-label={recorder.isRecording ? 'Stop recording' : 'Record call'}
          aria-expanded={openPanel === 'record'}
          title={recorder.isRecording ? 'Stop & save recording' : 'Record video call'}
          className={`h-11 w-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            recorder.isRecording
              ? 'bg-rose-600 text-white hover:bg-rose-700'
              : openPanel === 'record'
              ? 'bg-teal-700 text-white'
              : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          {recorder.isRecording ? (
            <Square className="h-4 w-4 fill-current" aria-hidden="true" />
          ) : (
            <Disc className="h-5 w-5" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void call.toggleScreenShare()}
          aria-label={call.isScreenSharing ? 'Stop sharing screen' : 'Share screen'}
          aria-pressed={call.isScreenSharing}
          className={`hidden sm:flex h-11 w-11 rounded-full items-center justify-center transition-colors cursor-pointer ${
            call.isScreenSharing
              ? 'bg-teal-700 text-white hover:bg-teal-600'
              : 'bg-slate-800 text-white hover:bg-slate-700'
          }`}
        >
          <MonitorUp className="h-5 w-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleHangUp}
          aria-label="End call"
          className="h-11 px-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <PhoneOff className="h-4 w-4" aria-hidden="true" />
          <span>End</span>
        </button>
      </div>
    </div>
  );
}
