interface OmniDeskLogoProps {
  size?: number;
  className?: string;
}

export function OmniDeskLogo({ size = 28, className = '' }: OmniDeskLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="omnidesk-grad" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="28" height="28" rx="8" fill="url(#omnidesk-grad)" />
      <path
        d="M16 7.5L23.5 11.8V20.2L16 24.5L8.5 20.2V11.8L16 7.5Z"
        stroke="white"
        strokeOpacity="0.92"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 7.5V16M16 16L23.5 11.8M16 16L8.5 11.8M16 16V24.5"
        stroke="white"
        strokeOpacity="0.58"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <circle cx="16" cy="16" r="2.2" fill="white" />
    </svg>
  );
}
