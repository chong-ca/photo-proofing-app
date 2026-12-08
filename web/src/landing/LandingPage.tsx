import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { publicPlans, publicPlansKey } from '../api/admin';
import { btn } from '../ui/button';
import { formatVnd } from '../ui/format';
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
  UploadIcon,
} from '../ui/icons';
import { COPY, type Lang, type LandingCopy } from './copy';

const DEFAULT_TITLE = 'Photo Proofing';
const HOME: Record<Lang, string> = { vi: '/', en: '/en' };
const FEATURE_ICONS = [HeartIcon, ChatIcon, LockIcon, CalendarIcon, CopyIcon, CompareIcon];
const STEP_ICONS = [UploadIcon, LinkIcon, CheckIcon];
// Ô ảnh minh hoạ bằng gradient: trang giới thiệu không dùng ảnh thật của khách nào.
const DEMO_TILES = [
  'from-rose-200 to-orange-100',
  'from-sky-200 to-indigo-100',
  'from-amber-200 to-rose-100',
  'from-emerald-200 to-teal-100',
  'from-fuchsia-200 to-pink-100',
  'from-slate-300 to-zinc-100',
];
const section = 'mx-auto max-w-6xl px-4 py-16 sm:py-20';
const heading = 'text-3xl font-semibold tracking-tight text-neutral-900 sm:text-4xl';

export function LandingPage({ lang }: { lang: Lang }) {
  const t = COPY[lang];

  // <html lang> và tiêu đề tab nằm ngoài cây React nên phải ghi thẳng vào document.
  useEffect(() => {
    const previousLang = document.documentElement.lang;
    document.documentElement.lang = lang;
    document.title = t.pageTitle;
    return () => {
      document.documentElement.lang = previousLang;
      document.title = DEFAULT_TITLE;
    };
  }, [lang, t.pageTitle]);

  return (
    <div className="min-h-dvh bg-white text-neutral-700">
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link to={HOME[lang]} className="flex items-center gap-2 font-semibold tracking-tight text-neutral-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-neutral-900" aria-hidden="true">
              <HeartIcon filled width={16} height={16} className="text-rose-400" />
            </span>
            Photo Proofing
          </Link>
          <nav className="ml-6 hidden gap-5 text-sm font-medium text-neutral-600 md:flex">
            <a href="#features" className="hover:text-neutral-900">{t.nav.features}</a>
            <a href="#how" className="hover:text-neutral-900">{t.nav.how}</a>
            <a href="#pricing" className="hover:text-neutral-900">{t.nav.pricing}</a>
            <a href="#faq" className="hover:text-neutral-900">{t.nav.faq}</a>
          </nav>
          <nav aria-label={t.nav.switchLabel} className="ml-auto flex gap-0.5 rounded-full bg-neutral-100 p-1 text-xs font-semibold">
            {(['vi', 'en'] as const).map((code) => (
              <Link
                key={code}
                to={HOME[code]}
                hrefLang={code}
                aria-current={code === lang ? 'page' : undefined}
                className={`rounded-full px-2.5 py-1 uppercase transition ${code === lang ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`}
              >
                {code}
              </Link>
            ))}
          </nav>
          <Link to="/studio/login" className={`${btn.ghost} hidden sm:inline-flex`}>
            {t.nav.login}
          </Link>
          <Link to="/studio/register" className={`${btn.primary} px-4 py-2`}>
            {t.nav.register}
          </Link>
        </div>
      </header>

      <main>
        <section className="bg-gradient-to-b from-rose-50/70 to-white">
          <div className={`${section} grid items-center gap-12 lg:grid-cols-2`}>
            <div>
              <p className="mb-4 inline-flex rounded-full bg-white px-3 py-1 text-xs font-semibold uppercase tracking-wide text-rose-600 shadow-sm ring-1 ring-rose-100">
                {t.hero.badge}
              </p>
              <h1 className="text-4xl font-semibold tracking-tight text-neutral-900 sm:text-6xl">{t.hero.title}</h1>
              <p className="mt-5 max-w-xl text-lg leading-relaxed text-neutral-600">{t.hero.subtitle}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link to="/studio/register" className={`${btn.accent} px-6 py-3 text-base`}>
                  {t.hero.primaryCta}
                </Link>
                <a href="#how" className={`${btn.secondary} px-6 py-3 text-base`}>
                  {t.hero.secondaryCta}
                </a>
              </div>
              <p className="mt-4 text-sm text-neutral-500">{t.hero.note}</p>
            </div>
            <DemoGallery t={t.demo} />
          </div>
        </section>

        <section className={section}>
          <h2 className={`${heading} text-center`}>{t.compare.title}</h2>
          <div className="mt-10 grid gap-4 md:grid-cols-2">
            <div className="rounded-3xl bg-neutral-50 p-7">
              <h3 className="mb-4 font-semibold text-neutral-500">{t.compare.oldTitle}</h3>
              <ul className="flex flex-col gap-3">
                {t.compare.oldItems.map((item) => (
                  <li key={item} className="flex gap-3 text-neutral-500">
                    <CloseIcon width={18} height={18} className="mt-0.5 shrink-0 text-neutral-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-3xl bg-neutral-900 p-7 text-white">
              <h3 className="mb-4 font-semibold">{t.compare.newTitle}</h3>
              <ul className="flex flex-col gap-3">
                {t.compare.newItems.map((item) => (
                  <li key={item} className="flex gap-3 text-neutral-200">
                    <CheckIcon width={18} height={18} className="mt-0.5 shrink-0 text-rose-400" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-16 bg-neutral-50">
          <div className={section}>
            <h2 className={`${heading} max-w-2xl`}>{t.how.title}</h2>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {t.how.steps.map((step, i) => {
                const Icon = STEP_ICONS[i] ?? CheckIcon;
                return (
                  <li key={step.title} className="rounded-3xl bg-white p-7 shadow-sm ring-1 ring-neutral-900/5">
                    <div className="mb-5 flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-900 text-sm font-semibold text-white">{i + 1}</span>
                      <Icon width={22} height={22} className="text-rose-500" />
                    </div>
                    <h3 className="text-lg font-semibold tracking-tight text-neutral-900">{step.title}</h3>
                    <p className="mt-2 leading-relaxed text-neutral-600">{step.body}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <section id="features" className={`${section} scroll-mt-16`}>
          <h2 className={heading}>{t.features.title}</h2>
          <p className="mt-3 max-w-2xl text-lg text-neutral-600">{t.features.subtitle}</p>
          <ul className="mt-10 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {t.features.items.map((item, i) => {
              const Icon = FEATURE_ICONS[i] ?? HeartIcon;
              return (
                <li key={item.title}>
                  <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                    <Icon width={22} height={22} />
                  </span>
                  <h3 className="text-lg font-semibold tracking-tight text-neutral-900">{item.title}</h3>
                  <p className="mt-2 leading-relaxed text-neutral-600">{item.body}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="bg-neutral-900 text-white">
          <div className={`${section} grid items-center gap-10 md:grid-cols-2`}>
            <div>
              <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t.brand.title}</h2>
              <p className="mt-4 text-lg text-neutral-300">{t.brand.body}</p>
            </div>
            <ul className="flex flex-col gap-3">
              {t.brand.points.map((point) => (
                <li key={point} className="flex items-center gap-3 rounded-2xl bg-white/5 px-5 py-4 ring-1 ring-white/10">
                  <CheckIcon width={18} height={18} className="shrink-0 text-rose-400" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Pricing lang={lang} t={t.pricing} />

        <section id="faq" className="scroll-mt-16 bg-neutral-50">
          <div className={`${section} max-w-3xl`}>
            <h2 className={`${heading} text-center`}>{t.faq.title}</h2>
            <div className="mt-10 flex flex-col gap-2">
              {t.faq.items.map((item) => (
                <details key={item.q} className="group rounded-2xl bg-white px-5 shadow-sm ring-1 ring-neutral-900/5">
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

        <section className={`${section} text-center`}>
          <h2 className={heading}>{t.cta.title}</h2>
          <p className="mx-auto mt-3 max-w-xl text-lg text-neutral-600">{t.cta.body}</p>
          <Link to="/studio/register" className={`${btn.accent} mt-8 px-7 py-3 text-base`}>
            {t.cta.button}
          </Link>
        </section>
      </main>

      <footer className="border-t border-neutral-200">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-8 text-sm text-neutral-500">
          <span className="font-semibold text-neutral-900">Photo Proofing</span>
          <span>{t.footer.tagline}</span>
          <span className="sm:ml-auto">
            © {new Date().getFullYear()} Photo Proofing. {t.footer.rights}
          </span>
        </div>
      </footer>
    </div>
  );
}

function DemoGallery({ t }: { t: LandingCopy['demo'] }) {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set([0, 3]));
  const toggle = (i: number) =>
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  return (
    <div className="mx-auto w-full max-w-md rounded-[2rem] bg-white p-4 shadow-2xl shadow-rose-900/10 ring-1 ring-neutral-900/5">
      <div className="mb-3 flex items-center justify-between px-1">
        <span className="font-semibold tracking-tight text-neutral-900">{t.albumTitle}</span>
        <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-sm font-medium text-rose-600">
          <HeartIcon filled width={14} height={14} />
          {t.picked(picked.size)}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {DEMO_TILES.map((gradient, i) => {
          const on = picked.has(i);
          return (
            <button
              key={gradient}
              type="button"
              aria-pressed={on}
              aria-label={on ? t.unpick(i + 1) : t.pick(i + 1)}
              onClick={() => toggle(i)}
              className={`relative aspect-[3/4] rounded-2xl bg-gradient-to-br ${gradient} transition active:scale-95 ${on ? 'ring-2 ring-rose-500 ring-offset-2' : ''}`}
            >
              <span
                className={`absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-full shadow-sm ${on ? 'animate-heart-pop bg-rose-500 text-white' : 'bg-white/90 text-neutral-500'}`}
              >
                <HeartIcon filled={on} width={16} height={16} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-xs text-neutral-400">{t.hint}</p>
    </div>
  );
}

function Pricing({ lang, t }: { lang: Lang; t: LandingCopy['pricing'] }) {
  const plans = useQuery({ queryKey: publicPlansKey, queryFn: ({ signal }) => publicPlans(signal) });
  // Bảng giá lấy từ máy chủ: lỗi hay chưa có gói thì ẩn cả mục, phần còn lại của trang vẫn dùng được.
  if (!plans.data || plans.data.length === 0) return null;

  return (
    <section id="pricing" className={`${section} scroll-mt-16`}>
      <h2 className={`${heading} text-center`}>{t.title}</h2>
      <p className="mx-auto mt-3 max-w-xl text-center text-lg text-neutral-600">{t.subtitle}</p>
      <ul className="mt-10 flex flex-wrap justify-center gap-4">
        {plans.data.map((plan) => (
          <li
            key={plan.code}
            aria-label={plan.name}
            className="flex w-full max-w-xs flex-col gap-5 rounded-3xl bg-white p-7 shadow-sm ring-1 ring-neutral-900/10"
          >
            <h3 className="text-lg font-semibold tracking-tight text-neutral-900">{plan.name}</h3>
            <p className="text-3xl font-semibold tracking-tight text-neutral-900">
              {plan.priceVnd === 0 ? t.free : formatVnd(plan.priceVnd, lang)}
              {plan.priceVnd > 0 && <span className="text-sm font-normal text-neutral-500"> {t.perYear}</span>}
            </p>
            <ul className="flex flex-col gap-2 text-sm">
              {[plan.albumsPerMonth === null ? t.unlimited : t.albums(plan.albumsPerMonth), ...t.included].map((line) => (
                <li key={line} className="flex gap-2">
                  <CheckIcon width={16} height={16} className="mt-0.5 shrink-0 text-rose-500" />
                  {line}
                </li>
              ))}
            </ul>
            <Link to="/studio/register" className={`${btn.primary} mt-auto`}>
              {t.cta}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
