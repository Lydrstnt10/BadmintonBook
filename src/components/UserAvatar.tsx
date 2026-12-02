import { useState, useEffect } from 'react';
import defaultAvatarImg from '../assets/images/avatar_player_default_1796229563999.jpg';

interface UserAvatarProps {
  src?: string;
  name: string;
  className?: string;
}

export function UserAvatar({ src, name, className = 'w-9 h-9' }: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const [fallbackError, setFallbackError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const resolvedSrc = !imgError && src ? src : defaultAvatarImg;

  if (fallbackError) {
    const initials = name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'P';

    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-slate-900 text-white font-display font-bold text-xs select-none ${className}`}
        aria-hidden="true"
      >
        {initials}
      </span>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={`Foto profil ${name}`}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!imgError && src) {
          setImgError(true);
        } else {
          setFallbackError(true);
        }
      }}
      className={`rounded-full object-cover bg-slate-200 ${className}`}
    />
  );
}
