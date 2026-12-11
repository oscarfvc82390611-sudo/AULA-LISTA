import React from 'react';
import { BRAND_NAME } from '../constants/education';

interface AulaListaLogoProps {
  variant?: 'light' | 'dark';
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const AulaListaLogo: React.FC<AulaListaLogoProps> = ({
  variant = 'dark',
  showWordmark = true,
  size = 'md',
}) => {
  const iconDim = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${iconDim} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="64"
          height="64"
          rx="14"
          fill={variant === 'dark' ? '#0B1F3A' : '#112C52'}
        />
        <rect
          x="2.5"
          y="2.5"
          width="59"
          height="59"
          rx="12"
          stroke="#1D63FF"
          strokeOpacity="0.32"
          strokeWidth="1.2"
        />
        {/* Open book */}
        <path
          d="M12 29C18.5 26.8 26 27.8 32 31.8C38 27.8 45.5 26.8 52 29V47.5C45.5 45.3 38 46.3 32 50.3C26 46.3 18.5 45.3 12 47.5V29Z"
          fill="#FFFFFF"
        />
        <path d="M32 31.8V50.3" stroke="#0B1F3A" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M16.5 33.4C21.2 32.1 25.8 32.9 29.4 35.1" stroke="#1D63FF" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.55" />
        <path d="M16.5 38.4C21.2 37.1 25.8 37.9 29.4 40.1" stroke="#06B6D4" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.65" />
        <path d="M47.5 33.4C42.8 32.1 38.2 32.9 34.6 35.1" stroke="#1D63FF" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.55" />
        <path d="M47.5 38.4C42.8 37.1 38.2 37.9 34.6 40.1" stroke="#06B6D4" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.65" />
        {/* AI neural arch */}
        <path d="M21.5 22.5L32 15.2L42.5 22.5" stroke="#1D63FF" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M21.5 22.5L32 28.2L42.5 22.5" stroke="#06B6D4" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M32 15.2V29.5" stroke="#DFB75B" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="21.5" cy="22.5" r="3.2" fill="#1D63FF" stroke="#FFFFFF" strokeWidth="1.3" />
        <circle cx="42.5" cy="22.5" r="3.2" fill="#06B6D4" stroke="#FFFFFF" strokeWidth="1.3" />
        <circle cx="32" cy="15.2" r="3.8" fill="#C89B3C" stroke="#FFFFFF" strokeWidth="1.3" />
      </svg>
      {showWordmark && (
        <span
          className={`font-display font-bold tracking-tight whitespace-nowrap ${textSize} ${
            variant === 'dark' ? 'text-[#0B1F3A]' : 'text-white'
          }`}
        >
          {BRAND_NAME}
        </span>
      )}
    </div>
  );
};
