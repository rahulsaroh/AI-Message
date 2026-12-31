import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildRecordingFilename,
  computeBothLayoutRects,
  computeCoverCrop,
  pickSupportedRecordingMimeType,
} from '../utils/callRecordingHelpers';
import type { RecordingTarget } from '../utils/callRecordingHelpers';

export interface UseCallRecorderOptions {
  peerName: string;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  localZoom?: number;
  localMirrored?: boolean;
  onNotice?: (message: string) => void;
}

export interface SavedRecordingSummary {
  filename: string;
  target: RecordingTarget;
  durationSec: number;
  sizeBytes: number;
  downloadUrl: string;
}

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const RECORD_FPS = 30;

function triggerDownload(url: string, filename: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  mirrored: boolean,
  zoom: number
) {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(dx, dy, dw, dh);
    return;
  }

  const baseCrop = computeCoverCrop(video.videoWidth, video.videoHeight, dw, dh);
  const safeZoom = Math.max(1, zoom);
  const sw = baseCrop.sw / safeZoom;
  const sh = baseCrop.sh / safeZoom;
  const sx = baseCrop.sx + (baseCrop.sw - sw) / 2;
  const sy = baseCrop.sy + (baseCrop.sh - sh) / 2;

  ctx.save();
  if (mirrored) {
    ctx.translate(dx + dw, dy);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, dw, dh);
  } else {
    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  }
  ctx.restore();
}

export function useCallRecorder({
  peerName,
  localStream,
  remoteStream,
  localZoom = 1,
  localMirrored = true,
  onNotice,
}: UseCallRecorderOptions) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const hiddenVideosRef = useRef<HTMLVideoElement[]>([]);
  const elapsedRef = useRef(0);
  const localZoomRef = useRef(localZoom);
  const localMirroredRef = useRef(localMirrored);
  const lastDownloadUrlRef = useRef<string | null>(null);
  const startTimeRef = useRef<number>(0);

  localZoomRef.current = localZoom;
  localMirroredRef.current = localMirrored;

  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeTarget, setActiveTarget] = useState<RecordingTarget | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [lastRecording, setLastRecording] = useState<SavedRecordingSummary | null>(null);

  const isSupported =
    typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined';

  const cleanupPipelines = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    canvasStreamRef.current?.getTracks().forEach((t) => t.stop());
    canvasStreamRef.current = null;

    hiddenVideosRef.current.forEach((v) => {
      v.pause();
      v.srcObject = null;
    });
    hiddenVideosRef.current = [];

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
  }, []);

  const mixAudioStreams = useCallback((streams: MediaStream[]): MediaStreamTrack[] => {
    const audioTracks = streams.flatMap((s) => s.getAudioTracks().filter((t) => t.readyState === 'live'));
    if (audioTracks.length === 0) return [];
    if (audioTracks.length === 1) return [audioTracks[0]];

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return [audioTracks[0]];

    try {
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const dest = ctx.createMediaStreamDestination();
      for (const stream of streams) {
        if (stream.getAudioTracks().some((t) => t.readyState === 'live')) {
          const source = ctx.createMediaStreamSource(stream);
          source.connect(dest);
        }
      }
      return dest.stream.getAudioTracks();
    } catch {
      return [audioTracks[0]];
    }
  }, []);

  const createHiddenVideo = (stream: MediaStream): HTMLVideoElement => {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    void video.play().catch(() => {});
    hiddenVideosRef.current.push(video);
    return video;
  };

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === 'inactive') return;
    try {
      recorder.stop();
    } catch {
      cleanupPipelines();
      setIsRecording(false);
      setIsPaused(false);
      setActiveTarget(null);
    }
  }, [cleanupPipelines]);

  const togglePauseRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.state === 'recording') {
      recorder.pause();
      setIsPaused(true);
    } else if (recorder.state === 'paused') {
      recorder.resume();
      setIsPaused(false);
    }
  }, []);

  const startRecording = useCallback(
    (target: RecordingTarget): boolean => {
      if (!isSupported) {
        onNotice?.('Video recording is not supported in this browser.');
        return false;
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        return false;
      }

      const hasRemote = Boolean(remoteStream && remoteStream.getTracks().length > 0);
      const hasLocal = Boolean(localStream && localStream.getTracks().length > 0);

      if (target === 'remote' && !hasRemote) {
        onNotice?.('Wait for the other person to join before recording their video.');
        return false;
      }
      if (target === 'local' && !hasLocal) {
        onNotice?.('Turn on your camera or microphone before recording yourself.');
        return false;
      }
      if (target === 'both' && !hasRemote && !hasLocal) {
        onNotice?.('No active camera or microphone streams available to record.');
        return false;
      }

      cleanupPipelines();
      let recordStream: MediaStream;

      if (target === 'local' && localStream) {
        // Use canvas when preview zoom > 1 so digital zoom is baked into recorded clip
        if (localZoomRef.current > 1 && localStream.getVideoTracks().length > 0) {
          const canvas = document.createElement('canvas');
          canvas.width = CANVAS_WIDTH;
          canvas.height = CANVAS_HEIGHT;
          const ctx = canvas.getContext('2d');
          if (!ctx) return false;
          const localVideo = createHiddenVideo(localStream);
          const renderFrame = () => {
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            drawVideoCover(
              ctx,
              localVideo,
              0,
              0,
              CANVAS_WIDTH,
              CANVAS_HEIGHT,
              localMirroredRef.current,
              localZoomRef.current
            );
            rafRef.current = window.requestAnimationFrame(renderFrame);
          };
          renderFrame();
          const cStream = canvas.captureStream(RECORD_FPS);
          canvasStreamRef.current = cStream;
          recordStream = new MediaStream([
            ...cStream.getVideoTracks(),
            ...mixAudioStreams([localStream]),
          ]);
        } else {
          recordStream = localStream;
        }
      } else if (target === 'remote' && remoteStream) {
        // Record remote video + mixed call audio (remote + local mic if present)
        const streamsForAudio = localStream ? [remoteStream, localStream] : [remoteStream];
        const mixedAudio = mixAudioStreams(streamsForAudio);
        recordStream = new MediaStream([
          ...remoteStream.getVideoTracks(),
          ...mixedAudio,
        ]);
      } else {
        // 'both': real-time side-by-side canvas compositor + mixed audio
        const canvas = document.createElement('canvas');
        canvas.width = CANVAS_WIDTH;
        canvas.height = CANVAS_HEIGHT;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          onNotice?.('Unable to initialize canvas recorder.');
          return false;
        }

        const remoteVideo = remoteStream ? createHiddenVideo(remoteStream) : null;
        const localVideo = localStream ? createHiddenVideo(localStream) : null;

        const renderFrame = () => {
          ctx.fillStyle = '#020617';
          ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

          const layout = computeBothLayoutRects(
            CANVAS_WIDTH,
            CANVAS_HEIGHT,
            Boolean(remoteVideo),
            Boolean(localVideo)
          );

          if (remoteVideo && layout.remote) {
            drawVideoCover(
              ctx,
              remoteVideo,
              layout.remote.x,
              layout.remote.y,
              layout.remote.w,
              layout.remote.h,
              false,
              1
            );
          }

          if (localVideo && layout.local) {
            drawVideoCover(
              ctx,
              localVideo,
              layout.local.x,
              layout.local.y,
              layout.local.w,
              layout.local.h,
              localMirroredRef.current,
              localZoomRef.current
            );
          }

          rafRef.current = window.requestAnimationFrame(renderFrame);
        };
        renderFrame();

        const cStream = canvas.captureStream(RECORD_FPS);
        canvasStreamRef.current = cStream;
        const audioStreams: MediaStream[] = [];
        if (remoteStream) audioStreams.push(remoteStream);
        if (localStream) audioStreams.push(localStream);
        recordStream = new MediaStream([
          ...cStream.getVideoTracks(),
          ...mixAudioStreams(audioStreams),
        ]);
      }

      const mimeType = pickSupportedRecordingMimeType((candidate) =>
        MediaRecorder.isTypeSupported(candidate)
      );

      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(recordStream, { mimeType })
          : new MediaRecorder(recordStream);
      } catch {
        cleanupPipelines();
        onNotice?.('Could not start video recording with current media stream.');
        return false;
      }

      chunksRef.current = [];
      elapsedRef.current = 0;
      startTimeRef.current = Date.now();
      setElapsedSec(0);
      setActiveTarget(target);
      setIsPaused(false);
      setIsRecording(true);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || 'video/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupPipelines();
        recorderRef.current = null;
        setIsRecording(false);
        setIsPaused(false);
        const recordedTarget = target;
        setActiveTarget(null);

        if (blob.size > 0) {
          if (lastDownloadUrlRef.current) {
            URL.revokeObjectURL(lastDownloadUrlRef.current);
          }
          const url = URL.createObjectURL(blob);
          lastDownloadUrlRef.current = url;
          const filename = buildRecordingFilename(peerName, recordedTarget, finalMime);
          triggerDownload(url, filename);
          setLastRecording({
            filename,
            target: recordedTarget,
            durationSec: Math.max(1, elapsedRef.current),
            sizeBytes: blob.size,
            downloadUrl: url,
          });
          onNotice?.(`Recording saved: ${filename}`);
        }
      };

      recorder.start(1000);
      recorderRef.current = recorder;
      return true;
    },
    [cleanupPipelines, isSupported, localStream, mixAudioStreams, onNotice, peerName, remoteStream]
  );

  // Live elapsed timer (pauses while recorder is paused)
  useEffect(() => {
    if (!isRecording || isPaused) return;
    const interval = window.setInterval(() => {
      elapsedRef.current += 1;
      setElapsedSec(elapsedRef.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRecording, isPaused]);

  // Clean up on unmount (auto-save any active recording)
  useEffect(() => {
    return () => {
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanupPipelines();
        }
      } else {
        cleanupPipelines();
      }
      if (lastDownloadUrlRef.current) {
        URL.revokeObjectURL(lastDownloadUrlRef.current);
      }
    };
  }, [cleanupPipelines]);

  return {
    isSupported,
    isRecording,
    isPaused,
    activeTarget,
    elapsedSec,
    lastRecording,
    startRecording,
    stopRecording,
    togglePauseRecording,
  };
}
