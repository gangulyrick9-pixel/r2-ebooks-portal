import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Unified Bookmark "R" brand mark for Rick's Library:
 * Deep obsidian-sepia rounded square (#1E1B18) with a brushed antique-gold
 * (#B45309 / #D49B4B) classical serif "R" whose left stem forms a notched ribbon.
 */
export function BrandLogo({ size = 40, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Rick's Library"
      className={className}
    >
      <defs>
        <linearGradient
          id="ricks-brass-gold"
          x1="24"
          y1="16"
          x2="76"
          y2="84"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#D69E4E" />
          <stop offset="48%" stopColor="#B45309" />
          <stop offset="100%" stopColor="#C98A3A" />
        </linearGradient>
      </defs>

      {/* Obsidian-sepia rounded square */}
      <rect x="0" y="0" width="100" height="100" rx="24" fill="#1E1B18" />

      {/* Classical serif "R" with left stem extending into a symmetrical bookmark notch */}
      <path
        fill="url(#ricks-brass-gold)"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M27.5 19 H52.5 C64.2 19 71.5 25.1 71.5 34.8 C71.5 42.4 66.8 48.2 59.3 50.6 L66.5 64.2 C69.3 69.5 72.1 72.6 76.2 74.1 L75.6 76.5 C67.2 76.8 61.5 73.1 57.5 65.4 L49.8 51.4 H41.2 V83.5 L35.5 77.6 L29.8 83.5 V26.8 C29.8 24.4 29 22.8 26.8 22.1 L27.5 19 Z M41.2 26.2 V44.8 H50.8 C57.8 44.8 61.6 41.2 61.6 35.4 C61.6 29.5 57.8 26.2 50.8 26.2 H41.2 Z"
      />
    </svg>
  );
}
