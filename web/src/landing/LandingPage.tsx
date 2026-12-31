import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import type { PublicPlan } from '@trap-anh/shared';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import { publicPlans, publicPlansKey } from '../api/admin';
import { btn } from '../ui/button';
import { formatVnd } from '../ui/format';
import { PRODUCT_MARK_URL, PRODUCT_NAME } from '../ui/product-brand';
import { SideMenu } from '../ui/SideMenu';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import {
  ChatIcon,
  CheckIcon,
  ChevronDownIcon,
  CloseIcon,
  CompareIcon,
  CopyIcon,
  HeartIcon,
  LinkIcon,
  LockIcon,
  CalendarIcon,
  StaggeredMenuIcon,
  UploadIcon,
} from '../ui/icons';
import { COPY, type Lang, type LandingCopy } from './copy';
import { DemoGallery } from './DemoGallery';
import { scrollToSection } from './section-scroll';
import { useLandingMotion } from './use-landing-motion';
import portrait from './images/portrait.webp';
import garden from './images/garden.webp';
import laughter from './images/laughter.webp';
import dinner from './images/dinner.webp';
import studioCover from './images/studio-cover.webp';
import workflowUpload from './images/workflow-upload.webp';
import workflowShare from './images/workflow-share.webp';
import workflowRetouch from './images/workflow-retouch.webp';
import './landing.css';
import './landing-motion.css';

const HOME: Record<Lang, string> = { vi: '/', en: '/en' };
const FEATURE_ICONS = [HeartIcon, ChatIcon, LockIcon, CalendarIcon, CopyIcon, CompareIcon];
const STEP_ICONS = [UploadIcon, LinkIcon, CheckIcon];
const STEP_IMAGES = [workflowUpload, workflowShare, workflowRetouch];
const section = 'landing-shell py-16 sm:py-24';
const heading = 'landing-heading';

export function LandingPage({ lang }: { lang: Lang }) {
  const t = COPY[lang];
  const headerRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const video = useResponsiveDialog();
  const menu = useResponsiveDialog('(min-width: 64rem)');
  const stopSectionScroll = useRef<(() => void) | undefined>(undefined);
  const navigate = useNavigate();
  const initialHash = useRef(useLocation().hash);
  const initialHashTarget = useRef<Element>(null);
  const plans = useQuery({ queryKey: publicPlansKey, queryFn: ({ signal }) => publicPlans(signal) }).data ?? [];
  const hasPricing = plans.length > 0;
  useLandingMotion(mainRef, lang, hasPricing);

  useLayoutEffect(() => () => stopSectionScroll.current?.(), [lang]);

  function openSection(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const hash = event.currentTarget.hash;
    const target = mainRef.current?.querySelector<HTMLElement>(hash);
    if (!target) return;
    event.preventDefault();
    menu.close();
    if (window.location.hash !== hash) void navigate({ hash }, { preventScrollReset: true });
    stopSectionScroll.current?.();
    stopSectionScroll.current = scrollToSection(target);
  }

  useLayoutEffect(() => {
    const header = headerRef.current;
    const main = mainRef.current;
    if (!header || !main) return;
    const setOffset = () => main.style.setProperty('--landing-header-height', `${header.offsetHeight}px`);
    setOffset();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(setOffset);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    // React có thể dựng đích sau khi trình duyệt đã thử cuộn, nhất là bảng giá tải từ API.
    const hash = initialHash.current;
    if (hash !== window.location.hash || !['#features', '#how', '#pricing', '#faq'].includes(hash)) return;
    const target = mainRef.current?.querySelector(hash);
    if (!target || target === initialHashTarget.current) return;
    const frame = requestAnimationFrame(() => {
      initialHashTarget.current = target;
      target.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [lang, hasPricing]);

  // <html lang> và tiêu đề tab nằm ngoài cây React nên phải ghi thẳng vào document.
  useEffect(() => {
    const previousLang = document.documentElement.lang;
    document.documentElement.lang = lang;
    document.title = t.pageTitle;
    return () => {
      document.documentElement.lang = previousLang;
      document.title = PRODUCT_NAME;
    };
  }, [lang, t.pageTitle]);

  const sectionLinks = (
    <>
      <a href="#features" onClick={openSection}>{t.nav.features}</a>
      <a href="#how" onClick={openSection}>{t.nav.how}</a>
      {hasPricing && <a href="#pricing" onClick={openSection}>{t.nav.pricing}</a>}
      <a href="#faq" onClick={openSection}>{t.nav.faq}</a>
    </>
  );
  const languageLinks = (['vi', 'en'] as const).map((code) => (
    <Link
      key={code}
      to={HOME[code]}
      hrefLang={code}
      aria-current={code === lang ? 'page' : undefined}
      className="rounded-button px-2.5 py-1 uppercase transition"
      onClick={menu.close}
    >
      {code}
    </Link>
  ));

  return (
    <div data-landing className="landing min-h-dvh">
      <header ref={headerRef} className="landing-header sticky top-0 z-30">
        <div className="landing-shell landing-header-row flex items-center gap-2 py-2 lg:gap-3 lg:py-3">
          <button
            {...menu.trigger}
            type="button"
            className="landing-menu-button"
            aria-label={t.nav.menu}
            onClick={() => {
              stopSectionScroll.current?.();
              menu.trigger.onClick();
            }}
          >
            <StaggeredMenuIcon />
          </button>
          <Link to={HOME[lang]} className="landing-wordmark flex shrink-0 items-center gap-2.5">
            <img className="landing-mark" src={PRODUCT_MARK_URL} width={32} height={32} alt="" />
            {PRODUCT_NAME}
          </Link>
          <nav aria-label={t.nav.menu} className="landing-nav hidden gap-5 whitespace-nowrap lg:ml-auto lg:flex">
            {sectionLinks}
          </nav>
          <nav aria-label={t.nav.switchLabel} className="landing-languages hidden gap-0.5 rounded-panel p-1 text-xs font-semibold lg:ml-auto lg:flex">
            {languageLinks}
          </nav>
          <Link to="/studio/login" className="landing-login hidden whitespace-nowrap rounded-button px-2.5 py-2 text-sm font-medium lg:inline-flex">
            {t.nav.login}
          </Link>
          <Link to="/studio/register" className={`${btn.primary} landing-primary landing-register ml-auto shrink-0 whitespace-nowrap lg:ml-0`}>
            <span className="lg:hidden">{t.nav.registerShort}</span>
            <span className="hidden lg:inline">{t.nav.register}</span>
          </Link>
        </div>
      </header>

      <SideMenu
        menu={menu}
        title={t.nav.menu}
        closeLabel={t.nav.closeMenu}
        className="landing-drawer"
        closeClassName="landing-menu-button"
      >
        <nav aria-label={t.nav.menu} className="landing-drawer-links">
          {sectionLinks}
        </nav>
        <nav aria-label={t.nav.switchLabel} className="landing-languages flex w-fit gap-0.5 rounded-panel p-1 text-sm font-semibold">
          {languageLinks}
        </nav>
        <Link to="/studio/login" className="landing-login landing-drawer-login" onClick={menu.close}>
          {t.nav.login}
        </Link>
      </SideMenu>

      <dialog {...video.dialog} aria-label={t.hero.secondaryCta} className="landing-video">
        <div className="flex items-center justify-between pl-4">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <img src={PRODUCT_MARK_URL} width={24} height={24} alt="" />
            {PRODUCT_NAME}
          </span>
          <button type="button" className="landing-menu-button" aria-label={t.hero.closeVideo} onClick={video.close}>
            <CloseIcon />
          </button>
        </div>
        {video.trigger['aria-expanded'] && (
          <video
            src="/demo/trap-anh-60s.mp4"
            aria-label={t.hero.secondaryCta}
            lang="vi"
            className="aspect-[9/16] w-full bg-black"
            controls
            playsInline
            autoPlay
          />
        )}
      </dialog>

      <main ref={mainRef}>
        <section className="landing-hero">
          <div className="landing-shell landing-hero-layout grid items-center">
            <div className="landing-intro">
              <p className="landing-eyebrow mb-5">
                {t.hero.badge}
              </p>
              <h1 className="landing-hero-title">{t.hero.titleLead}{' '}<em>{t.hero.titleAccent}</em></h1>
              <p className="landing-hero-description mt-6 max-w-xl leading-relaxed">{t.hero.subtitle}</p>
              <div className="mt-8 flex flex-wrap gap-2.5 max-[380px]:flex-col">
                <Link to="/studio/register" className={`${btn.primary} landing-primary px-3 py-3 sm:px-5`}>
                  {t.hero.primaryCta}
                </Link>
                <button
                  {...video.trigger}
                  type="button"
                  className="landing-hero-link inline-flex items-center justify-center gap-2 rounded-button px-3 py-3 text-sm font-medium sm:px-4"
                >
                  <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M3 2.7a1 1 0 0 1 1.5-.86l9 5.3a1 1 0 0 1 0 1.72l-9 5.3A1 1 0 0 1 3 13.3Z" />
                  </svg>
                  {t.hero.secondaryCta}
                </button>
              </div>
              <p className="landing-hero-note mt-5 text-sm">{t.hero.note}</p>
            </div>
            <DemoGallery t={t.demo} />
          </div>
        </section>

        <section id="how" tabIndex={-1} className="landing-tint">
          <div className={section}>
            <h2 data-landing-reveal className={`${heading} max-w-2xl`}>{t.how.title}</h2>
            <ol data-landing-stagger className="mt-10 grid gap-3 md:grid-cols-3">
              {t.how.steps.map((step, i) => {
                const Icon = STEP_ICONS[i] ?? CheckIcon;
                return (
                  <li key={step.title} data-landing-reveal className="landing-step overflow-hidden rounded-panel">
                    <img src={STEP_IMAGES[i]} alt="" loading="lazy" decoding="async" className="landing-step-image" />
                    <div className="p-5 sm:p-6">
                      <div className="mb-3 flex items-center gap-2.5">
                        <Icon width={20} height={20} className="landing-red-text shrink-0" />
                        <h3 className="text-lg font-semibold tracking-tight">{step.title}</h3>
                      </div>
                      <p className="leading-relaxed text-neutral-600">{step.body}</p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section className={`${section} landing-compare`}>
          <h2 data-landing-reveal className={`${heading} text-center`}>{t.compare.title}</h2>
          <div data-landing-stagger className="mt-10 grid gap-4 md:grid-cols-2">
            <div data-landing-reveal className="landing-compare-old rounded-panel p-6 sm:p-8">
              <h3 className="mb-4 text-lg font-semibold">{t.compare.oldTitle}</h3>
              <ul className="landing-compare-list">
                {t.compare.oldItems.map((item) => (
                  <li key={item} className="flex gap-3">
                    <CloseIcon width={18} height={18} className="mt-0.5 shrink-0 text-neutral-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div data-landing-reveal className="landing-compare-new rounded-panel p-6 sm:p-8">
              <h3 className="mb-4 text-lg font-semibold">{t.compare.newTitle}</h3>
              <ul className="landing-compare-list">
                {t.compare.newItems.map((item) => (
                  <li key={item} className="flex gap-3">
                    <CheckIcon width={18} height={18} className="landing-accent-text mt-0.5 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="features" tabIndex={-1} className={section}>
          <div data-landing-reveal>
            <h2 className={heading}>{t.features.title}</h2>
            <p className="mt-3 max-w-2xl text-lg text-neutral-600">{t.features.subtitle}</p>
          </div>
          <ul data-landing-stagger className="landing-features mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {t.features.items.map((item, i) => {
              const Icon = FEATURE_ICONS[i] ?? HeartIcon;
              return (
                <li key={item.title} data-landing-reveal className={`landing-feature ${i < 2 ? 'landing-feature-visual lg:col-span-2' : ''}`}>
                  <span className="landing-feature-icon">
                    <Icon width={22} height={22} />
                  </span>
                  <h3 className="text-lg font-semibold tracking-tight text-neutral-900">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-neutral-600">{item.body}</p>
                  {i === 0 && (
                    <div className="landing-feature-film" aria-hidden="true">
                      {[portrait, garden, laughter].map((photo, index) => (
                        <div key={photo}>
                          <img src={photo} alt="" loading="lazy" decoding="async" />
                          {index === 1 && <HeartIcon filled width={16} height={16} />}
                        </div>
                      ))}
                    </div>
                  )}
                  {i === 1 && (
                    <div className="landing-feature-note" aria-hidden="true">
                      <img src={dinner} alt="" loading="lazy" decoding="async" />
                      <span><ChatIcon width={15} height={15} />{t.features.sampleNote}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="landing-brand">
          <div className={`${section} grid items-center gap-10 md:grid-cols-2`}>
            <div data-landing-reveal>
              <h2 className={heading}>{t.brand.title}</h2>
              <p className="landing-brand-copy mt-4 max-w-lg text-lg">{t.brand.body}</p>
              <ul className="mt-7 flex flex-col gap-3">
                {t.brand.points.map((point) => (
                  <li key={point} className="flex items-center gap-3">
                    <CheckIcon width={19} height={19} className="landing-accent-text shrink-0" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
            <figure data-landing-reveal className="landing-brand-cover">
              <img src={studioCover} alt="" loading="lazy" decoding="async" />
              <figcaption>{t.demo.albumTitle}</figcaption>
            </figure>
          </div>
        </section>

        {hasPricing && <Pricing lang={lang} plans={plans} t={t.pricing} />}

        <section id="faq" tabIndex={-1} className="landing-tint">
          <div className={`${section} landing-faq`}>
            <h2 data-landing-reveal className={`${heading} text-center`}>{t.faq.title}</h2>
            <div data-landing-stagger className="mt-10 flex flex-col gap-2">
              {t.faq.items.map((item) => (
                <details key={item.q} data-landing-reveal className="landing-question group px-3 sm:px-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-neutral-900 [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDownIcon width={18} height={18} className="shrink-0 text-neutral-400 transition group-open:rotate-180" />
                  </summary>
                  <p className="pb-5 leading-relaxed text-neutral-600">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section data-landing-reveal className={`${section} landing-final text-center`}>
          <h2 className={heading}>{t.cta.title}</h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-neutral-600">{t.cta.body}</p>
          <Link to="/studio/register" className={`${btn.primary} landing-primary mt-8 px-7 py-3 text-base`}>
            {t.cta.button}
          </Link>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-shell flex flex-wrap items-center gap-x-6 gap-y-2 py-8 text-sm">
          <span className="landing-wordmark">{PRODUCT_NAME}</span>
          <span>{t.footer.tagline}</span>
          <span className="sm:ml-auto">
            © {new Date().getFullYear()} {PRODUCT_NAME}. {t.footer.rights}
          </span>
        </div>
      </footer>
    </div>
  );
}

function Pricing({ lang, plans, t }: { lang: Lang; plans: PublicPlan[]; t: LandingCopy['pricing'] }) {
  return (
    <section id="pricing" tabIndex={-1} className={section}>
      <div data-landing-reveal>
        <h2 className={`${heading} text-center`}>{t.title}</h2>
        <p className="mx-auto mt-3 max-w-xl text-center text-lg text-neutral-600">{t.subtitle}</p>
      </div>
      <ul data-landing-stagger className="mt-10 flex flex-wrap justify-center gap-4">
        {plans.map((plan) => (
          <li
            key={plan.code}
            data-landing-reveal
            aria-label={plan.name}
            className={`landing-plan flex w-full max-w-xs flex-col gap-5 rounded-panel p-7 ${plan.priceVnd === 0 ? 'landing-plan-free' : ''}`}
          >
            <h3 className="text-lg font-semibold tracking-tight text-neutral-900">{plan.name}</h3>
            <p className="text-3xl font-semibold tracking-tight text-neutral-900">
              {plan.priceVnd === 0 ? t.free : formatVnd(plan.priceVnd, lang)}
              {plan.priceVnd > 0 && <span className="text-sm font-normal text-neutral-500"> {t.perYear}</span>}
            </p>
            <ul className="flex flex-col gap-2 text-sm">
              {[plan.albumsPerMonth === null ? t.unlimited : t.albums(plan.albumsPerMonth), ...t.included].map((line) => (
                <li key={line} className="flex gap-2">
                  <CheckIcon width={16} height={16} className="landing-red-text mt-0.5 shrink-0" />
                  {line}
                </li>
              ))}
            </ul>
            <Link to="/studio/register" className={`${btn.primary} landing-primary mt-auto`}>
              {t.cta}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
