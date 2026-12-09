import { useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { flyHeart } from '../ui/FlyingHeart';
import { CheckIcon, HeartIcon } from '../ui/icons';
import type { LandingCopy } from './copy';
import embrace from './images/embrace.webp';
import portrait from './images/portrait.webp';
import garden from './images/garden.webp';
import laughter from './images/laughter.webp';
import bouquet from './images/bouquet.webp';
import dinner from './images/dinner.webp';

const PHOTOS = [embrace, portrait, garden, laughter, bouquet, dinner];

export function DemoGallery({ t }: { t: LandingCopy['demo'] }) {
  const galleryRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set([0, 3]));
  const [submitted, setSubmitted] = useState(false);

  useLayoutEffect(() => {
    const hearts = galleryRef.current?.querySelectorAll('[data-demo-heart]');
    return () => { if (hearts?.length) gsap.killTweensOf(hearts); };
  }, []);

  function toggle(index: number) {
    if (submitted) return;
    const selecting = !picked.has(index);
    setPicked((current) => {
      const next = new Set(current);
      if (selecting) next.add(index);
      else next.delete(index);
      return next;
    });

    const heart = galleryRef.current?.querySelector<HTMLElement>(`[data-demo-heart="${index}"]`);
    if (!heart) return;
    if (!selecting) {
      gsap.killTweensOf(heart);
      gsap.set(heart, { opacity: 0 });
      return;
    }
    flyHeart(heart);
  }

  return (
    <div ref={galleryRef} className="landing-gallery landing-intro-preview">
      <div className="landing-gallery-header">
        <div>
          <p className="landing-gallery-label">{t.preview}</p>
          <p className="landing-gallery-title">{t.albumTitle}</p>
        </div>
        <span role="status" className="landing-gallery-counter">
          {submitted ? <CheckIcon width={14} height={14} /> : <HeartIcon filled width={14} height={14} />}
          {t.picked(picked.size)}
        </span>
      </div>
      <div className="landing-gallery-grid">
        {PHOTOS.map((photo, index) => {
          const on = picked.has(index);
          return (
            <button
              key={photo}
              type="button"
              aria-pressed={on}
              aria-label={on ? t.unpick(index + 1) : t.pick(index + 1)}
              disabled={submitted}
              onClick={() => toggle(index)}
              className="landing-gallery-tile"
            >
              <span className="landing-gallery-image">
                <img src={photo} alt="" decoding="async" fetchPriority={index === 0 ? 'high' : 'auto'} />
              </span>
              <span className="landing-gallery-heart">
                <HeartIcon filled={on} width={16} height={16} />
              </span>
              <span aria-hidden="true" className="landing-gallery-flight">
                <span data-demo-heart={index} className="landing-gallery-flight-shape">
                  <HeartIcon filled width="100%" height="100%" strokeWidth={0} />
                </span>
              </span>
            </button>
          );
        })}
      </div>
      <div className="landing-gallery-footer">
        <p aria-live="polite" className="landing-gallery-hint">{submitted ? t.submitted(picked.size) : t.hint}</p>
        <button type="button" disabled={picked.size === 0} className="landing-gallery-submit" onClick={() => setSubmitted(!submitted)}>
          {submitted ? t.chooseAgain : t.submit}
          {!submitted && <CheckIcon width={16} height={16} />}
        </button>
      </div>
    </div>
  );
}
