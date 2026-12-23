import type { CSSProperties } from 'react';

export function spotlightPanelPosition(rect: DOMRect | null): CSSProperties | undefined {
  if (!rect) return undefined;
  const margin = 12;
  const width = Math.min(448, window.innerWidth - 2 * margin);
  const above = rect.top - 2 * margin;
  const below = window.innerHeight - rect.bottom - 2 * margin;
  const openBelow = below >= 250 || below >= above;
  const room = openBelow ? below : above;
  if (room < 180) return undefined;
  return {
    width,
    left: Math.max(margin, Math.min(rect.left + (rect.width - width) / 2, window.innerWidth - width - margin)),
    maxHeight: room,
    ...(openBelow ? { top: rect.bottom + margin } : { bottom: window.innerHeight - rect.top + margin }),
  };
}

export function GuideSpotlight({ rect }: { rect: DOMRect }) {
  return (
    <div
      aria-hidden="true"
      data-dialog-spotlight=""
      className="pointer-events-none absolute rounded-panel border-2 border-primary shadow-[0_0_0_200vmax_rgba(0,0,0,0.5)]"
      style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}
    />
  );
}
