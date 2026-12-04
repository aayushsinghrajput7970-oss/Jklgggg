import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', showText = true }) => {
  const dim = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-11 h-11' : 'w-8 h-8';
  const textClass =
    size === 'sm'
      ? 'text-base font-bold tracking-tight'
      : size === 'lg'
      ? 'text-2xl font-bold tracking-tight'
      : 'text-lg font-bold tracking-tight';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${dim} shrink-0 drop-shadow-sm`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="aayushBgGrad" x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#191130" />
            <stop offset="100%" stopColor="#090711" />
          </linearGradient>
          <linearGradient id="aayushBrandGrad" x1="14" y1="12" x2="50" y2="52" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#E9D5FF" />
            <stop offset="45%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
          <linearGradient id="aayushRingGrad" x1="2" y1="2" x2="62" y2="62" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A78BFA" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.35" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="16" fill="url(#aayushBgGrad)" />
        <rect
          x="1.5"
          y="1.5"
          width="61"
          height="61"
          rx="14.5"
          stroke="url(#aayushRingGrad)"
          strokeWidth="1.5"
        />
        <path d="M32 12L49.5 48.5H41L32 29L23 48.5H14.5L32 12Z" fill="url(#aayushBrandGrad)" />
        <path d="M24.5 39.5H39.5" stroke="#F8FAFC" strokeWidth="3.1" strokeLinecap="round" />
        <path
          d="M32 16.5L34.2 21L38.7 23.2L34.2 25.4L32 29.9L29.8 25.4L25.3 23.2L29.8 21L32 16.5Z"
          fill="#F8FAFC"
          fillOpacity="0.92"
        />
      </svg>
      {showText && (
        <span className={`${textClass} font-display bg-gradient-to-r from-slate-900 via-violet-800 to-slate-900 dark:from-white dark:via-violet-200 dark:to-cyan-200 bg-clip-text text-transparent`}>
          AAYUSH AI
        </span>
      )}
    </span>
  );
};
