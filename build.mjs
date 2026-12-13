import { cp, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const project = await realpath(fileURLToPath(new URL('.', import.meta.url)));
const source = path.join(project, 'dist');
const output = path.join(project, 'build');
const domain = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
const address = process.env.SITE_URL?.trim() || (domain ? `https://${domain}` : '');
const site = address ? new URL(address) : null;

if (site) {
  if (site.protocol !== 'https:' || site.username || site.password || site.search || site.hash) {
    throw new Error('SITE_URL must be a public HTTPS address without credentials, a query, or a fragment.');
  }
  if (!site.pathname.endsWith('/')) site.pathname += '/';
}

const escapeMarkup = value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const template = await readFile(path.join(source, 'index.html'), 'utf8');
const marker = '    <!-- PUBLIC_URL_METADATA -->';
if (!template.includes(marker)) throw new Error('The page template is missing its URL metadata marker.');

const imageAlt = 'Иллюстрация женщины в светлом костюме в кресле и имя Евгении Новосёловой';
const tags = site ? [
  `<link rel="canonical" href="${escapeMarkup(site.href)}" />`,
  `<meta property="og:url" content="${escapeMarkup(site.href)}" />`,
  `<meta property="og:image" content="${escapeMarkup(new URL('assets/social-preview.jpg', site).href)}" />`,
  '<meta property="og:image:type" content="image/jpeg" />',
  '<meta property="og:image:width" content="1200" />',
  '<meta property="og:image:height" content="630" />',
  `<meta property="og:image:alt" content="${imageAlt}" />`,
  '<meta name="twitter:card" content="summary_large_image" />',
] : [];

const existing = await realpath(output).catch(error => {
  if (error.code !== 'ENOENT') throw error;
  return null;
});
if (existing && existing !== output) throw new Error('The build directory resolves outside its expected path.');

const staging = await mkdtemp(path.join(project, '.build-'));
try {
  await cp(source, staging, { recursive: true });
  await writeFile(path.join(staging, 'index.html'), template.replace(marker, tags.map(tag => `    ${tag}`).join('\n')));
  if (site) {
    await writeFile(path.join(staging, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${new URL('sitemap.xml', site).href}\n`);
    await writeFile(path.join(staging, 'sitemap.xml'), [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      `  <url><loc>${escapeMarkup(site.href)}</loc></url>`,
      '</urlset>',
      '',
    ].join('\n'));
  }
  await rm(output, { recursive: true, force: true });
  await rename(staging, output);
} finally {
  await rm(staging, { recursive: true, force: true });
}

console.log(site ? `Built static site for ${site.href} in build/` : 'Built static preview in build/');
