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
  const iconDim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-14 h-14' : 'w-11 h-11';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <img
        src="/aulalista-icon.png"
        alt={BRAND_NAME}
        referrerPolicy="no-referrer"
        className={`${iconDim} shrink-0 object-contain drop-shadow-sm`}
      />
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
