import { useLayoutEffect, useRef, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import type { Lang } from './copy';

const MOTION = {
  full: '(prefers-reduced-motion: no-preference)',
  reduced: '(prefers-reduced-motion: reduce)',
};

export function useLandingMotion(mainRef: RefObject<HTMLElement | null>, lang: Lang, hasPricing: boolean) {
  const revealed = useRef(new WeakSet<HTMLElement>());

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || typeof window.matchMedia !== 'function') return;
    const intro = main.querySelector('.landing-intro');
    const gallery = main.querySelector('.landing-intro-preview');
    if (!intro || !gallery) return;
    const root = document.getElementById('root');
    if (root?.hasAttribute('data-prerendered')) {
      // Khách đã thấy phần này từ HTML dựng sẵn: chạy lại hiệu ứng sẽ làm nó chớp tắt.
      root.removeAttribute('data-prerendered');
      return;
    }

    const media = gsap.matchMedia();
    media.add(MOTION, ({ conditions }) => {
      if (!conditions?.full) {
        gsap.from([...intro.children, gallery], { opacity: 0.7, duration: 0.28, stagger: 0.024, clearProps: 'opacity' });
        return;
      }
      gsap.timeline({ defaults: { duration: 0.68, ease: 'power3.out', clearProps: 'opacity,transform' } })
        .from([...intro.children], { opacity: 0, y: 22, stagger: 0.075 }, 0)
        .from(gallery, { opacity: 0, y: 32, scale: 0.975 }, 0.14);
    });
    return () => media.revert();
  }, [mainRef, lang]);

  useLayoutEffect(() => {
    const main = mainRef.current;
    if (!main || typeof window.matchMedia !== 'function') return;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    media.add(MOTION, ({ conditions }) => {
      const full = conditions?.full;
      for (const element of main.querySelectorAll<HTMLElement>('[data-landing-reveal]')) {
        if (revealed.current.has(element) || element.getBoundingClientRect().top < window.innerHeight - 40) continue;
        const group = element.parentElement;
        const order = group?.hasAttribute('data-landing-stagger') ? [...group.children].indexOf(element) : 0;
        gsap.fromTo(element, full ? { opacity: 0.25, y: 24 } : { opacity: 0.7 }, {
          opacity: 1,
          ...(full ? { y: 0 } : {}),
          delay: full ? Math.max(0, order % 3) * 0.075 : 0,
          duration: full ? 0.65 : 0.25,
          ease: 'power3.out',
          clearProps: full ? 'opacity,transform' : 'opacity',
          onComplete: () => { revealed.current.add(element); },
          scrollTrigger: { trigger: element, start: 'top 92%', once: true },
        });
      }
    });
    return () => media.revert();
  }, [mainRef, lang, hasPricing]);
}
