import { useState } from 'react';
import { Cpu } from 'lucide-react';

export interface SafeImageProps {
  src: string;
  alt: string;
  fallbackTitle?: string;
  className?: string;
}

export function SafeImage({
  src,
  alt,
  fallbackTitle,
  className = '',
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-[var(--surface-elevated)] text-[var(--text-muted)] ${className}`}
      >
        <Cpu className="w-8 h-8 opacity-60" aria-hidden="true" />
        {fallbackTitle && (
          <span className="text-xs font-medium text-[var(--text-secondary)] px-4 text-center">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
