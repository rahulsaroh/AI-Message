export type RecordingTarget = 'remote' | 'local' | 'both';

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface DrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
];

export function pickSupportedRecordingMimeType(
  isSupported: (mimeType: string) => boolean
): string {
  for (const candidate of MIME_CANDIDATES) {
    if (isSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

export function getExtensionForMimeType(mimeType: string): 'mp4' | 'webm' {
  return mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}

export function buildRecordingFilename(
  peerName: string,
  target: RecordingTarget,
  mimeType: string,
  now: Date = new Date()
): string {
  const safePeer =
    peerName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24) || 'call';

  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const ext = getExtensionForMimeType(mimeType);
  return `postline-${safePeer}-${target}-${stamp}.${ext}`;
}

/**
 * Computes object-cover source crop coordinates so video frames fill
 * their target canvas region without stretching or letterboxing.
 */
export function computeCoverCrop(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): CropRect {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) {
    return { sx: 0, sy: 0, sw: Math.max(0, srcW), sh: Math.max(0, srcH) };
  }
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;

  if (srcRatio > dstRatio) {
    const sw = srcH * dstRatio;
    return {
      sx: (srcW - sw) / 2,
      sy: 0,
      sw,
      sh: srcH,
    };
  }

  const sh = srcW / dstRatio;
  return {
    sx: 0,
    sy: (srcH - sh) / 2,
    sw: srcW,
    sh,
  };
}

/**
 * Computes clean layout rectangles for recording both participants
 * (side-by-side split when both are present, or full frame when only one is active).
 */
export function computeBothLayoutRects(
  canvasW: number,
  canvasH: number,
  hasRemote: boolean,
  hasLocal: boolean
): { remote: DrawRect | null; local: DrawRect | null } {
  if (hasRemote && hasLocal) {
    const gap = 8;
    const halfW = Math.floor((canvasW - gap) / 2);
    return {
      remote: { x: 0, y: 0, w: halfW, h: canvasH },
      local: { x: halfW + gap, y: 0, w: canvasW - halfW - gap, h: canvasH },
    };
  }
  if (hasRemote) {
    return {
      remote: { x: 0, y: 0, w: canvasW, h: canvasH },
      local: null,
    };
  }
  if (hasLocal) {
    return {
      remote: null,
      local: { x: 0, y: 0, w: canvasW, h: canvasH },
      };
  }
  return { remote: null, local: null };
}
