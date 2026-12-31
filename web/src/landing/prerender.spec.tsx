import { describe, expect, it } from 'vitest';
import { COPY, type Lang } from './copy';
import { renderLanding } from './prerender';

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('HTML dựng sẵn của trang giới thiệu', () => {
  it.each<[Lang, string]>([['vi', 'https://trapanh.shop/'], ['en', 'https://trapanh.shop/en']])(
    '%s có đủ tiêu đề, mô tả, địa chỉ chính thức và ảnh chia sẻ',
    (lang, url) => {
      const head = parse(renderLanding(lang).head);
      const content = (selector: string) => head.querySelector(selector)?.getAttribute('content');
      expect(head.title).toBe(COPY[lang].pageTitle);
      expect(content('meta[name="description"]')).toBe(COPY[lang].pageDescription);
      expect(head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(url);
      expect([...head.querySelectorAll('link[rel="alternate"]')].map((link) => [link.getAttribute('hreflang'), link.getAttribute('href')])).toEqual([
        ['vi', 'https://trapanh.shop/'],
        ['en', 'https://trapanh.shop/en'],
        ['x-default', 'https://trapanh.shop/'],
      ]);
      expect(content('meta[property="og:url"]')).toBe(url);
      expect(content('meta[property="og:title"]')).toBe(COPY[lang].pageTitle);
      expect(content('meta[property="og:image"]')).toBe('https://trapanh.shop/brand/share.jpg');
    },
  );

  it.each<Lang>(['vi', 'en'])('%s có nội dung chính mà không cần chạy JavaScript', (lang) => {
    const page = parse(renderLanding(lang).body);
    const t = COPY[lang];
    expect(page.querySelectorAll('h1')).toHaveLength(1);
    expect(page.querySelector('h1')?.textContent).toBe(`${t.hero.titleLead} ${t.hero.titleAccent}`);
    for (const { q, a } of t.faq.items) {
      expect(page.body.textContent).toContain(q);
      expect(page.body.textContent).toContain(a);
    }
  });

  it('không ghi cứng bảng giá, vì giá do admin đổi trên hệ thống', () => {
    expect(parse(renderLanding('vi').body).querySelector('#pricing')).toBeNull();
  });
});
