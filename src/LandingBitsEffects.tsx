import { pageZoom } from './pageZoom';
import { useCallback, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';

/**
 * Restrained React Bits-inspired SpotlightCard.
 * Tracks pointer position via CSS custom properties (zero React re-renders per frame)
 * to illuminate a hairline specular surface and top border without heavy neon glow.
 */
export function SpotlightCard({
  children,
  className = '',
  style,
  reveal = false,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  reveal?: boolean;
}) {
  const cardRef = useRef<HTMLElement>(null);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const el = cardRef.current;
    if (!el || event.pointerType === 'touch') return;
    const rect = el.getBoundingClientRect();
    const zoom = pageZoom();
    el.style.setProperty('--rb-spot-x', `${((event.clientX - rect.left) / zoom).toFixed(1)}px`);
    el.style.setProperty('--rb-spot-y', `${((event.clientY - rect.top) / zoom).toFixed(1)}px`);
  }, []);

  const handlePointerLeave = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.removeProperty('--rb-spot-x');
    el.style.removeProperty('--rb-spot-y');
  }, []);

  return (
    <article
      ref={cardRef}
      className={`rb-spotlight-card ${className}`.trim()}
      style={style}
      data-reveal={reveal ? '' : undefined}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <span className="rb-spotlight-surface" aria-hidden="true" />
      <span className="rb-spotlight-edge" aria-hidden="true" />
      <div className="rb-spotlight-inner">{children}</div>
    </article>
  );
}

/**
 * Restrained React Bits-inspired BlurText reveal for editorial tab transitions.
 * Mount with a changing `key` to gently unblur and settle heading or lead copy.
 */
export function BlurTextReveal({
  as = 'span',
  children,
  className = '',
  delayMs = 0,
}: {
  as?: 'h3' | 'p' | 'span';
  children: ReactNode;
  className?: string;
  delayMs?: number;
}) {
  const Tag = as;
  const style = delayMs ? ({ '--rb-blur-delay': `${delayMs}ms` } as CSSProperties) : undefined;
  return (
    <Tag className={`rb-blur-reveal ${className}`.trim()} style={style}>
      {children}
    </Tag>
  );
}

/**
 * Restrained React Bits-inspired ShinyLabel for monospace track tags / indices.
 */
export function ShinyLabel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={`rb-shiny-label ${className}`.trim()}>{children}</span>;
}
