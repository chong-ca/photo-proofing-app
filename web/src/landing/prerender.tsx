import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { createQueryClient } from '../query-client';
import { PRODUCT_NAME, SITE_URL } from '../ui/product-brand';
import { COPY, type Lang } from './copy';
import { LandingPage } from './LandingPage';

const PATH: Record<Lang, string> = { vi: '/', en: '/en' };
const LOCALE: Record<Lang, string> = { vi: 'vi_VN', en: 'en_US' };

function Head({ lang }: { lang: Lang }) {
  const { pageTitle, pageDescription } = COPY[lang];
  const url = SITE_URL + PATH[lang];
  return (
    <>
      <title>{pageTitle}</title>
      <meta name="description" content={pageDescription} />
      <link rel="canonical" href={url} />
      <link rel="alternate" hrefLang="vi" href={SITE_URL + PATH.vi} />
      <link rel="alternate" hrefLang="en" href={SITE_URL + PATH.en} />
      <link rel="alternate" hrefLang="x-default" href={SITE_URL + PATH.vi} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={PRODUCT_NAME} />
      <meta property="og:locale" content={LOCALE[lang]} />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={pageDescription} />
      <meta property="og:image" content={`${SITE_URL}/brand/share.jpg`} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta name="twitter:card" content="summary_large_image" />
    </>
  );
}

/** HTML của trang giới thiệu, dựng lúc build. Bảng giá lấy từ API nên chỉ hiện khi trang đã chạy. */
export function renderLanding(lang: Lang): { head: string; body: string } {
  return {
    head: renderToString(<Head lang={lang} />),
    body: renderToString(
      <QueryClientProvider client={createQueryClient()}>
        <StaticRouter location={PATH[lang]}>
          <LandingPage lang={lang} />
        </StaticRouter>
      </QueryClientProvider>,
    ),
  };
}
