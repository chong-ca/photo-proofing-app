// Chạy sau `vite build`: tạo index.html và en.html có sẵn nội dung cho Google và Zalo/Facebook,
// còn khung trống ban đầu thành app.html cho album, studio và admin.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = new URL('.', import.meta.url);
const dist = new URL('dist/', root);
const bundle = new URL('node_modules/.tmp/prerender/', root);

await build({
  root: fileURLToPath(root),
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: { ssr: 'src/landing/prerender.tsx', outDir: fileURLToPath(bundle), emptyOutDir: true, copyPublicDir: false, manifest: false },
});
const { renderLanding } = await import(new URL('prerender.js', bundle).href);

const shell = await readFile(new URL('index.html', dist), 'utf8');
const manifest = JSON.parse(await readFile(new URL('.vite/manifest.json', dist), 'utf8'));

/** CSS của trang chủ và mọi chunk nó import tĩnh; thiếu file nào thì nội dung dựng sẵn hiện ra vỡ bố cục. */
function cssOf(key, seen = new Set()) {
  if (seen.has(key)) return [];
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Manifest không có ${key}`);
  return [...(chunk.imports ?? []).flatMap((item) => cssOf(item, seen)), ...(chunk.css ?? [])];
}

function replaceOnce(html, pattern, value) {
  if (html.split(pattern).length !== 2) throw new Error(`index.html phải có đúng một chỗ khớp ${pattern}`);
  return html.replace(pattern, () => value);
}

const styles = [...new Set(cssOf('src/landing/LandingPage.tsx'))]
  .filter((file) => !shell.includes(`/${file}"`))
  .map((file) => `<link rel="stylesheet" crossorigin href="/${file}">`)
  .join('');

await writeFile(new URL('app.html', dist), shell);
for (const [lang, file] of [['vi', 'index.html'], ['en', 'en.html']]) {
  const { head, body } = renderLanding(lang);
  let html = replaceOnce(shell, /<html lang="vi">/, `<html lang="${lang}">`);
  html = replaceOnce(html, /<meta name="description"[^>]*>/, '');
  html = replaceOnce(html, /<title>[^<]*<\/title>/, head);
  html = replaceOnce(html, /<\/head>/, `${styles}</head>`);
  html = replaceOnce(html, /<div id="root"><\/div>/, `<div id="root" data-prerendered>${body}</div>`);
  await writeFile(new URL(file, dist), html);
}
