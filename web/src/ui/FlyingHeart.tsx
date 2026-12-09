import { useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { HeartIcon } from './icons';

export function flyHeart(heart: HTMLElement, rise = 104) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  gsap.killTweensOf(heart);
  gsap.set(heart, { opacity: 1, y: 6, scale: 0.6, rotation: reduced ? 0 : -13 });
  return gsap.to(heart, {
    keyframes: [
      { duration: reduced ? 0.13 : 0.21, scale: 1.16, y: -5, rotation: 0, ease: 'back.out(1.4)' },
      { duration: reduced ? 0.4 : 0.7, opacity: 0, y: -(reduced ? Math.min(27, rise) : rise), scale: 0.7, rotation: reduced ? 0 : 13, ease: 'power1.out' },
    ],
  });
}

export function FlyingHeart({ className, rise }: { className: string; rise?: number }) {
  const heart = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!heart.current) return;
    const animation = flyHeart(heart.current, rise);
    return () => { animation.kill(); };
  }, [rise]);

  return (
    <span aria-hidden="true" className={`pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 ${className}`}>
      <span ref={heart} data-testid="flying-heart" className="block aspect-square w-full text-[#ff445d] opacity-0 drop-shadow-[0_3px_11px_rgba(102,4,24,0.44)]">
        <HeartIcon filled width="100%" height="100%" strokeWidth={0} />
      </span>
    </span>
  );
}
