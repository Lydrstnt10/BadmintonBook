import { useState } from 'react';

interface CourtImageProps {
  src: string;
  alt: string;
  code?: string;
  className?: string;
}

export function CourtImage({ src, alt, code = 'COURT', className = '' }: CourtImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white p-6 ${className}`}
        role="img"
        aria-label={alt}
      >
        <svg
          className="w-12 h-12 text-blue-300/80 mb-2"
          viewBox="0 0 64 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <rect x="2" y="2" width="60" height="36" rx="2" />
          <line x1="32" y1="2" x2="32" y2="38" strokeDasharray="3 2" />
          <line x1="2" y1="7" x2="62" y2="7" />
          <line x1="2" y1="33" x2="62" y2="33" />
          <line x1="22" y1="2" x2="22" y2="38" />
          <line x1="42" y1="2" x2="42" y2="38" />
        </svg>
        <span className="font-mono text-xs tracking-wider text-blue-200">{code}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
