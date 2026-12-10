import { useId, type SVGProps } from 'react';

export function GeminiSparkleIcon({ size = 16, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  const uid = useId();
  const clipId = `${uid}-clip`;
  const redId = `${uid}-red`;
  const yellowId = `${uid}-yellow`;
  const greenId = `${uid}-green`;
  const blueId = `${uid}-blue`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <defs>
        <clipPath id={clipId}>
          <path d="M12 1.4C12.45 7.45 16.55 11.55 22.6 12C16.55 12.45 12.45 16.55 12 22.6C11.55 16.55 7.45 12.45 1.4 12C7.45 11.55 11.55 7.45 12 1.4Z" />
        </clipPath>
        <radialGradient id={redId} cx="12" cy="3.2" r="10.8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#EA4335" />
          <stop offset="58%" stopColor="#EA4335" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#EA4335" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={yellowId} cx="3.2" cy="12" r="10.8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBC04" />
          <stop offset="60%" stopColor="#FBBC04" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#FBBC04" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={greenId} cx="12" cy="20.8" r="10.8" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34A853" />
          <stop offset="60%" stopColor="#34A853" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#34A853" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={blueId} cx="20.8" cy="12" r="11.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="66%" stopColor="#4285F4" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#4285F4" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="24" height="24" fill="#4285F4" />
        <rect x="0" y="0" width="24" height="24" fill={`url(#${redId})`} />
        <rect x="0" y="0" width="24" height="24" fill={`url(#${yellowId})`} />
        <rect x="0" y="0" width="24" height="24" fill={`url(#${greenId})`} />
        <rect x="0" y="0" width="24" height="24" fill={`url(#${blueId})`} />
      </g>
    </svg>
  );
}

export function ClaudeBurstIcon({ size = 16, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <path
        fill="#D97757"
        d="M17.304 3.541l-3.672 6.816 5.932-4.294a.75.75 0 0 1 1.078 1.028l-5.302 4.918 6.95-.47a.75.75 0 0 1 .16 1.49l-6.854.996 5.647 3.854a.75.75 0 0 1-.826 1.252l-5.736-3.71 2.757 6.322a.75.75 0 0 1-1.364.622l-3.138-6.112-1.084 6.842a.75.75 0 0 1-1.482-.234l.836-6.866-4.79 4.97a.75.75 0 0 1-1.096-1.024l4.66-5.134-6.774 1.454a.75.75 0 0 1-.314-1.466l6.716-1.694-6.08-3.284a.75.75 0 0 1 .714-1.32l6.182 3.128-3.516-5.948a.75.75 0 0 1 1.29-.764l3.732 5.792.41-6.924a.75.75 0 0 1 1.498.088l-.156 6.942 3.452-6.776a.75.75 0 0 1 1.298.752Z"
      />
    </svg>
  );
}

export function DeepSeekWhaleIcon({ size = 16, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <path
        fill="#4D6BFE"
        d="M21.95 11.45c-.38-.52-1.04-.7-1.68-.58-.75.14-1.26.44-1.68.82-.34-1.92-1.56-3.82-3.44-5.06-2.22-1.46-5.12-1.78-7.44-.74-.54.24-.92.62-.96 1.04-.04.46.32.86.88 1.04.76.24 1.42.68 1.88 1.28-.92-.22-1.92-.16-2.82.22-1.24.52-2.06 1.54-2.44 2.7-.58-.86-1.42-1.66-2.46-2.02-.48-.16-.96.1-.98.58-.04.88.24 1.86.82 2.66-.54.3-.94.78-1.04 1.32-.08.44.28.82.74.76.96-.12 1.86-.56 2.52-1.18.66 2.48 2.48 4.46 5.06 5.24 3.48 1.06 7.56.16 10.12-2.24 1.84-1.72 3.04-4.12 2.96-5.84Zm-9.9 6.32c-1.56-.14-2.88-.92-3.72-2.04.88.34 1.9.42 2.94.22.58-.12 1.18.14 1.44.64.26.5-.02 1.24-.66 1.18Z"
      />
      <circle cx="15.35" cy="11.15" r="1.05" fill="#ffffff" />
    </svg>
  );
}

export function ProviderModelIcon({ modelId, provider, size = 16 }: { modelId: string; provider?: string; size?: number }) {
  const key = `${provider || ''} ${modelId}`.toLowerCase();
  if (key.includes('gemini')) return <GeminiSparkleIcon size={size} />;
  if (key.includes('claude') || key.includes('opus') || key.includes('sonnet') || key.includes('haiku')) {
    return <ClaudeBurstIcon size={size} />;
  }
  if (key.includes('deepseek')) {
    return <DeepSeekWhaleIcon size={size} />;
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7.5" stroke="#5f6368" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.6" fill="#5f6368" />
    </svg>
  );
}

export function GaugeMeterIcon({ size = 15, color = 'currentColor', className, ...props }: SVGProps<SVGSVGElement> & { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true" {...props}>
      <path
        d="M3.6 14.2A7.2 7.2 0 1 1 16.4 14.2"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <path
        d="M4.6 14.8H15.4"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.72"
      />
      <path
        d="M10 12.4L13.5 8.1"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="10" cy="12.6" r="1.35" fill={color} />
    </svg>
  );
}

export function ShieldAlertOutlineIcon({ size = 15, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true" {...props}>
      <path
        d="M10 2.4L15.8 4.8V9.7C15.8 13.45 13.35 16.4 10 17.6C6.65 16.4 4.2 13.45 4.2 9.7V4.8L10 2.4Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M10 6.7V10.6" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" />
      <circle cx="10" cy="13.2" r="0.9" fill="currentColor" />
    </svg>
  );
}

export function LiveWaveSparkleIcon({ size = 18, className, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true" {...props}>
      <rect x="4.5" y="10.2" width="2.2" height="5.6" rx="1.1" fill="currentColor" />
      <rect x="8.8" y="6.8" width="2.2" height="12.4" rx="1.1" fill="currentColor" />
      <rect x="13.1" y="9.4" width="2.2" height="7.2" rx="1.1" fill="currentColor" />
      <path
        d="M18.2 4.2C18.55 6.35 19.65 7.45 21.8 7.8C19.65 8.15 18.55 9.25 18.2 11.4C17.85 9.25 16.75 8.15 14.6 7.8C16.75 7.45 17.85 6.35 18.2 4.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function FrostCornerFiligree({ position }: { position: 'top-right' | 'bottom-left' }) {
  return (
    <svg
      className={`iua-frost-filigree is-${position}`}
      viewBox="0 0 180 96"
      fill="none"
      aria-hidden="true"
    >
      <g stroke="#7eb4e8" strokeLinecap="round" opacity="0.46">
        <path d="M180 6L138 36M162 2L144 30M176 22L148 38M154 24L134 16M146 32L122 30" strokeWidth="1.15" />
        <path d="M178 40L132 62M164 48L150 68M174 58L142 74M148 54L126 52" strokeWidth="0.95" />
        <path d="M136 2L116 26M126 14L108 14M122 20L106 30" strokeWidth="0.85" />
        <path d="M108 4L96 18M98 12L86 12" strokeWidth="0.7" opacity="0.7" />
        <path d="M174 72L152 88M166 80L154 94" strokeWidth="0.8" opacity="0.65" />
      </g>
      <g fill="#a6cef4" opacity="0.55">
        <circle cx="152" cy="14" r="1.4" />
        <circle cx="168" cy="30" r="1.6" />
        <circle cx="136" cy="42" r="1.2" />
        <circle cx="158" cy="56" r="1.3" />
        <circle cx="120" cy="20" r="1.1" />
        <circle cx="142" cy="68" r="1.1" />
        <circle cx="102" cy="10" r="0.9" />
      </g>
    </svg>
  );
}
