import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseProfile, DRAFT } from './src/content/schema.ts';
import { parseSite, type Site } from './src/content/siteSchema.ts';
import { parseYamlFile } from './src/content/yamlError.ts';
import { setupMotion } from './src/ui/motion.ts';
import { portfolioHTML } from './src/ui/portfolioHtml.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const PROFILE_YAML = here('./content/profile.yaml');
const SITE_YAML = here('./content/site.yaml');
/** content/*.yaml, parsed and checked (a mistake stops the build with a clear message) */
const loadProfile = () => parseProfile(parseYamlFile(readFileSync(PROFILE_YAML, 'utf8'), 'content/profile.yaml'));
const loadSite = () => parseSite(parseYamlFile(readFileSync(SITE_YAML, 'utf8'), 'content/site.yaml'));
let profile = loadProfile();
let site: Site = loadSite();
/** index.html placeholders like {{site.cabin.hint}} → the text from site.yaml (HTML-escaped) */
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
function fillSite(html: string): string {
  const out = html.replace(/\{\{site\.([\w.]+)\}\}/g, (m, path: string) => {
    const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], site);
    if (typeof v !== 'string') throw new Error(`index.html refers to site.${path}, which is not text in content/site.yaml`);
    return escHtml(v);
  });
  return out.replace('<!--HELP_ROWS-->', site.cabin.help.map((r) => `<dt>${escHtml(r.what)}</dt><dd><span class="h-mouse">${escHtml(r.how)}</span><span class="h-touch">${escHtml(r.touch)}</span></dd>`).join('\n        '));
}

/** import '…/profile.yaml' in the browser bundle → the parsed data as a JS module */
function yamlContent(): Plugin {
  return {
    name: 'yaml-content',
    transform(code, id) {
      if (!id.endsWith('.yaml')) return null;
      return { code: `export default ${JSON.stringify(parseYamlFile(code, id.replace(/^.*\/content\//, 'content/')))};`, map: null };
    },
    handleHotUpdate(ctx) {
      try {
        if (ctx.file === PROFILE_YAML) profile = loadProfile();
        if (ctx.file === SITE_YAML) { site = loadSite(); ctx.server.ws.send({ type: 'full-reload' }); }
      } catch (err) { console.error(String(err)); }
    },
  };
}

/**
 * The standard portfolio is also published as plain HTML, rendered from the
 * same content module: a static /portfolio/ page (fast, no WebGL, linkable for
 * recruiters) and a <noscript> fallback inside the immersive page.
 */
function staticPortfolio(): Plugin {
  const css = () => readFileSync(here('./src/fonts.css'), 'utf8') + '\n' + readFileSync(here('./src/style.css'), 'utf8') + '\n' + readFileSync(here('./src/ui/portfolio.css'), 'utf8');
  const page = () => `<!doctype html>
<html lang="en" class="pf-html">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(site.page.title)}</title>
<meta name="description" content="${escHtml(site.page.description)}" />
<meta name="theme-color" content="#eef0f3" />
<link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://stevensonbrian.github.io/portfolio/" />
<meta property="og:title" content="${escHtml(site.page.title)}" />
<meta property="og:description" content="${escHtml(site.page.description)}" />
<meta property="og:image" content="https://stevensonbrian.github.io/og-cover.png?v=4" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="627" />
<meta property="og:image:alt" content="Brian Stevenson – My Portfolio" />
<meta name="twitter:card" content="summary_large_image" />
${readFileSync(here('./index.html'), 'utf8').match(/<link rel="icon"[^>]*>/)?.[0] ?? ''}
<style>${css()}</style>
</head>
<body class="pf-page">
<main class="portfolio" id="portfolio" aria-labelledby="pf-name">
${portfolioHTML(profile, { draft: DRAFT, overlay: false, cabinHref: '../', assetBase: '../', text: site.portfolio })}
</main>
<script>
/* a route stop or deep link opens the leg it points at */
(function () { function open() { var d = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d && d.tagName === 'DETAILS') d.open = true; }
  addEventListener('hashchange', open); open();
  document.querySelectorAll('.pf-map-scroll').forEach(function (m) { m.scrollLeft = m.scrollWidth; }); })();
(${setupMotion.toString()})(document.getElementById('portfolio'), null);
</script>
</body>
</html>`;
  // [text](address) → a link (the only markup the notes page understands)
  const inline = (t: string) => escHtml(t).replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, txt: string, href: string) =>
    `<a href="${href}"${/^https?:/.test(href) ? ' rel="noopener"' : ''}>${txt}</a>`);
  const notesPage = () => `<!doctype html>
<html lang="en" class="pf-html">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escHtml(site.notes.title)} – ${escHtml(profile.name)}</title>
<meta name="description" content="${escHtml(site.notes.title)} for ${escHtml(profile.name)}'s portfolio." />
<meta name="theme-color" content="#eef0f3" />
<link rel="preload" href="/fonts/inter-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin />
${readFileSync(here('./index.html'), 'utf8').match(/<link rel="icon"[^>]*>/)?.[0] ?? ''}
<style>${css()}</style>
</head>
<body class="pf-page">
<main class="portfolio pf-notes-page" id="portfolio">
<div class="pf-wrap pf-notes">
<p><a class="pf-back" href="../portfolio/"><span aria-hidden="true">←</span> ${escHtml(profile.name)}</a></p>
<h1>${escHtml(site.notes.title)}</h1>
${site.notes.updated ? `<p class="pf-updated">${escHtml(site.notes.updated)}</p>` : ''}
${site.notes.sections.map((sec) => `<h2>${escHtml(sec.heading)}</h2>\n${sec.body.map((b) => `<p>${inline(b)}</p>`).join('\n')}`).join('\n')}
<footer class="pf-foot"><p class="pf-legal">© ${new Date().getFullYear()} ${escHtml(profile.name)}</p></footer>
</div>
</main>
</body>
</html>`;
  const notices = () => {
    const lic = (pkg: string, file = 'LICENSE') => readFileSync(here(`./node_modules/${pkg}/${file}`), 'utf8').trim();
    const block = (name: string, text: string) => `${'='.repeat(72)}\n${name}\n${'='.repeat(72)}\n\n${text}\n`;
    return [
      `Third-party notices for ${profile.name}'s portfolio site.\nThe site's own code and artwork are not covered by these licenses.\nFont licenses (SIL Open Font License 1.1) are in the fonts/ folder next to the font files.\n`,
      block('three.js', lic('three')),
      block('topojson-client', lic('topojson-client')),
      block('world-atlas', lic('world-atlas') + '\n\nMap data: Natural Earth (naturalearthdata.com), public domain.'),
    ].join('\n');
  };
  return {
    name: 'static-portfolio',
    transformIndexHtml: { order: 'pre', handler: (html) => {
      let out = fillSite(html).replace('<!--PORTFOLIO_STATIC-->', portfolioHTML(profile, { draft: DRAFT, overlay: false, cabinHref: './', text: site.portfolio }));
      if (profile.resume.url) out = out.replace('href="portfolio/#pf-resume"', `href="${profile.resume.url}" target="_blank" rel="noopener"`);
      return out;
    } },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url && /^\/notes\/?(\?.*)?$/.test(req.url)) { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(notesPage()); return; }
        if (req.url === '/THIRD-PARTY-NOTICES.txt') { res.setHeader('Content-Type', 'text/plain; charset=utf-8'); res.end(notices()); return; }
        if (req.url && /^\/portfolio\/?(\?.*)?(#.*)?$/.test(req.url.split('#')[0])) {
          if (!req.url.startsWith('/portfolio/')) { res.statusCode = 301; res.setHeader('Location', '/portfolio/'); res.end(); return; }
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(page());
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'portfolio/index.html', source: page() });
      this.emitFile({ type: 'asset', fileName: 'notes/index.html', source: notesPage() });
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: notices() });
    },
  };
}

// base './' so the build works from any GitHub Pages path.
export default defineConfig({
  base: './',
  plugins: [yamlContent(), staticPortfolio()],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
