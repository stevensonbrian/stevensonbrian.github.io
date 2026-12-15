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
  return out.replace('<!--HELP_ROWS-->', site.cabin.help.map((r) => `<dt>${escHtml(r.what)}</dt><dd>${escHtml(r.how)}</dd>`).join('\n        '));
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
<meta name="theme-color" content="#070b18" />
<meta property="og:type" content="website" />
<meta property="og:url" content="https://stevensonbrian.github.io/portfolio/" />
<meta property="og:title" content="${escHtml(site.page.title)}" />
<meta property="og:description" content="${escHtml(site.page.description)}" />
<meta property="og:image" content="https://stevensonbrian.github.io/og-cover.png" />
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
  return {
    name: 'static-portfolio',
    transformIndexHtml: { order: 'pre', handler: (html) => {
      let out = fillSite(html).replace('<!--PORTFOLIO_STATIC-->', portfolioHTML(profile, { draft: DRAFT, overlay: false, cabinHref: './', text: site.portfolio }));
      if (profile.resume.url) out = out.replace('href="portfolio/#pf-resume"', `href="${profile.resume.url}" target="_blank" rel="noopener"`);
      return out;
    } },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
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
    },
  };
}

// base './' so the build works from any GitHub Pages path.
export default defineConfig({
  base: './',
  plugins: [yamlContent(), staticPortfolio()],
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
