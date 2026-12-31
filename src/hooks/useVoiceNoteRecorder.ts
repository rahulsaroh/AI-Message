import { useCallback, useEffect, useRef, useState } from 'react';

export interface VoiceNoteResult {
  dataUrl: string;
  durationSec: number;
  mimeType: string;
  transcript?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceNoteRecorder() {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const speechRef = useRef<SpeechRecognitionInstance | null>(null);
  const transcriptRef = useRef<string>('');

  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);

  const stopTracks = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (speechRef.current) {
      try {
        speechRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      speechRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopTracks();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
    };
  }, [stopTracks]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    setError(null);
    setLiveTranscript('');
    transcriptRef.current = '';

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not supported in this browser.');
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      // Optional live Web Speech API transcription on supported browsers
      const SpeechCtor = getSpeechRecognitionCtor();
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = navigator.language || 'en-US';
          rec.onresult = (event) => {
            const parts: string[] = [];
            for (let i = 0; i < event.results.length; i += 1) {
              parts.push(event.results[i][0].transcript);
            }
            const combined = parts.join(' ').trim();
            transcriptRef.current = combined;
            setLiveTranscript(combined);
          };
          rec.onerror = () => {
            // Keep audio recording running even if speech engine fails
          };
          rec.start();
          speechRef.current = rec;
        } catch {
          speechRef.current = null;
        }
      }

      recorder.start(200);
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setIsRecording(true);

      timerRef.current = window.setInterval(() => {
        setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }, 250);

      return true;
    } catch {
      stopTracks();
      setError('Microphone access was denied.');
      return false;
    }
  }, [stopTracks]);

  const cancelRecording = useCallback(() => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.ondataavailable = null;
      rec.onstop = null;
      rec.stop();
    }
    recorderRef.current = null;
    chunksRef.current = [];
    transcriptRef.current = '';
    setLiveTranscript('');
    stopTracks();
    setIsRecording(false);
    setElapsedSec(0);
  }, [stopTracks]);

  const stopAndCapture = useCallback((): Promise<VoiceNoteResult | null> => {
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') {
        stopTracks();
        setIsRecording(false);
        resolve(null);
        return;
      }

      const finalDuration = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
      const mimeType = rec.mimeType || 'audio/webm';
      const capturedTranscript = transcriptRef.current.trim();

      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        recorderRef.current = null;
        stopTracks();
        setIsRecording(false);
        setElapsedSec(0);
        setLiveTranscript('');
        transcriptRef.current = '';

        if (blob.size === 0) {
          resolve(null);
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          resolve(
            dataUrl
              ? {
                  dataUrl,
                  durationSec: finalDuration,
                  mimeType,
                  ...(capturedTranscript ? { transcript: capturedTranscript } : {}),
                }
              : null
          );
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      };

      rec.stop();
    });
  }, [stopTracks]);

  return {
    isRecording,
    elapsedSec,
    liveTranscript,
    error,
    clearError: () => setError(null),
    startRecording,
    cancelRecording,
    stopAndCapture,
  };
}
