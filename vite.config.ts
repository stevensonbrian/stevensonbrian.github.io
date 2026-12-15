import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { parseProfile, DRAFT } from './src/content/schema.ts';
import { setupMotion } from './src/ui/motion.ts';
import { portfolioHTML } from './src/ui/portfolioHtml.ts';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const PROFILE_YAML = here('./content/profile.yaml');
/** content/profile.yaml, parsed and checked (a mistake stops the build with a clear message) */
const loadProfile = () => parseProfile(YAML.parse(readFileSync(PROFILE_YAML, 'utf8')));
let profile = loadProfile();

/** import '…/profile.yaml' in the browser bundle → the parsed data as a JS module */
function yamlContent(): Plugin {
  return {
    name: 'yaml-content',
    transform(code, id) {
      if (!id.endsWith('.yaml')) return null;
      return { code: `export default ${JSON.stringify(YAML.parse(code))};`, map: null };
    },
    handleHotUpdate(ctx) {
      if (ctx.file !== PROFILE_YAML) return;
      try { profile = loadProfile(); } catch (err) { console.error(String(err)); }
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
<title>${profile.name} — Portfolio</title>
<meta name="description" content="${profile.name} — ${profile.headline.replace(/&/g, '&amp;')}." />
<meta name="theme-color" content="#070b18" />
<style>${css()}</style>
</head>
<body class="pf-page">
<main class="portfolio" id="portfolio" aria-labelledby="pf-name">
${portfolioHTML(profile, { draft: DRAFT, overlay: false, cabinHref: '../', assetBase: '../' })}
</main>
<script>
/* a route stop or deep link opens the leg it points at */
(function () { function open() { var d = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (d && d.tagName === 'DETAILS') d.open = true; }
  addEventListener('hashchange', open); open(); })();
(${setupMotion.toString()})(document.getElementById('portfolio'), null);
</script>
</body>
</html>`;
  return {
    name: 'static-portfolio',
    transformIndexHtml: (html) => {
      let out = html.replace('<!--PORTFOLIO_STATIC-->', portfolioHTML(profile, { draft: DRAFT, overlay: false, cabinHref: './' }));
      if (profile.resume.url) out = out.replace('href="portfolio/#pf-resume"', `href="${profile.resume.url}" target="_blank" rel="noopener"`);
      return out;
    },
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
