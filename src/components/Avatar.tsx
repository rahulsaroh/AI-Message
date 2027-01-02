import { useState } from 'react';
import { ShieldAlert, KeyRound, Landmark, Tag, User } from 'lucide-react';
import type { MessageCategory } from '../types';

interface AvatarProps {
  name?: string | null;
  category: MessageCategory;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-12 w-12 text-sm',
};

function getInitials(name?: string | null): string {
  const safe = typeof name === 'string' ? name : String(name ?? '');
  const cleaned = safe.replace(/[^a-zA-Z0-9 ]/g, '').trim();
  if (!cleaned) return '';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Avatar({ name, category, src, size = 'md' }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim = SIZE_CLASSES[size];
  const safeName = typeof name === 'string' ? name.trim() : '';

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={safeName ? `${safeName} avatar` : 'User avatar'}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${dim} shrink-0 rounded-full object-cover bg-slate-200`}
      />
    );
  }

  if (category === 'otp') {
    return (
      <div className={`${dim} shrink-0 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 flex items-center justify-center`}>
        <KeyRound className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  if (category === 'bank') {
    return (
      <div className={`${dim} shrink-0 rounded-full bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center`}>
        <Landmark className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  if (category === 'spam') {
    return (
      <div className={`${dim} shrink-0 rounded-full bg-rose-50 text-rose-700 border border-rose-200/80 flex items-center justify-center`}>
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  if (category === 'promo') {
    return (
      <div className={`${dim} shrink-0 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 flex items-center justify-center`}>
        <Tag className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  if (category === 'others') {
    return (
      <div className={`${dim} shrink-0 rounded-full bg-slate-100 text-slate-600 border border-slate-200/80 flex items-center justify-center`}>
        <User className="h-4 w-4" aria-hidden="true" />
      </div>
    );
  }

  const initials = getInitials(safeName);
  return (
    <div className={`${dim} shrink-0 rounded-full bg-slate-200/80 text-slate-700 font-semibold flex items-center justify-center`}>
      {initials ? initials : <User className="h-4 w-4" aria-hidden="true" />}
    </div>
  );
}
