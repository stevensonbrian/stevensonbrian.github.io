import { profile, DRAFT } from '../content/profile';
import { site } from '../content/site';
import { portfolioHTML } from './portfolioHtml';
import { setupMotion } from './motion';

/**
 * In-cabin overlay version of the standard portfolio: same markup as the
 * static /portfolio/ page, plus a back control and a section scroll-spy.
 */
export function renderPortfolio(el: HTMLElement, onBack: () => void) {
  el.innerHTML = portfolioHTML(profile, { draft: DRAFT, overlay: true, text: site.portfolio });
  el.querySelector('#pf-back')!.addEventListener('click', onBack);
  el.prepend(macWindowBar(onBack));

  // in-page navigation scrolls the overlay (not the window) and keeps focus sensible
  el.querySelectorAll<HTMLAnchorElement>('a[href^="#pf-"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const target = el.querySelector<HTMLElement>(a.getAttribute('href')!);
      if (!target) return;
      e.preventDefault();
      if (target instanceof HTMLDetailsElement) target.open = true;
      target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
      const h = target.querySelector<HTMLElement>('h2, summary') ?? target;
      h.setAttribute('tabindex', '-1');
      h.focus({ preventScroll: true });
    });
  });
  setupScrollSpy(el);
  setupMotion(el, el);
  // print every leg expanded
  addEventListener('beforeprint', () => el.querySelectorAll('details.pf-leg').forEach((d) => ((d as HTMLDetailsElement).open = true)));
}

export function setupScrollSpy(root: HTMLElement, scroller: Element | null = root) {
  const links = new Map<string, HTMLAnchorElement>();
  root.querySelectorAll<HTMLAnchorElement>('.pf-side a[data-section]').forEach((a) => links.set(`pf-${a.dataset.section}`, a));
  const visible = new Set<string>();
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) (en.isIntersecting ? visible.add(en.target.id) : visible.delete(en.target.id));
    const first = [...links.keys()].find((id) => visible.has(id));
    links.forEach((a, id) => (id === first ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  }, { root: scroller === document.documentElement ? null : scroller, rootMargin: '-15% 0px -55% 0px' });
  root.querySelectorAll('.pf-section').forEach((s) => io.observe(s));
}

/**
 * The title bar of a macOS Safari window, shown when the page sits framed over the laptop
 * (hidden otherwise by CSS). Red closes the window and yellow "minimises" it, both back into
 * the laptop; green zooms the window to fill more of the screen.
 */
function macWindowBar(onClose: () => void): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'mac-bar';
  const host = location.host && !/^(localhost|127\.)/.test(location.host) ? location.host : 'stevensonbrian.github.io';
  const ic = (d: string, w = 1.6) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  bar.innerHTML = `
    <div class="mac-left">
      <div class="mac-lights">
        <button type="button" class="mac-light mac-close" data-act="close" aria-label="${site.portfolio.explore_cabin}">${ic('<path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>', 2.4)}</button>
        <button type="button" class="mac-light mac-min" data-act="close" tabindex="-1" aria-hidden="true">${ic('<path d="M7.5 12h9"/>', 2.4)}</button>
        <button type="button" class="mac-light mac-zoom" data-act="zoom" tabindex="-1" aria-hidden="true">${ic('<path d="M8.6 15.4V9.6l5.8 5.8zM15.4 8.6v5.8L9.6 8.6z" fill="currentColor" stroke="none"/>')}</button>
      </div>
      <span class="mac-tool mac-sidebar" aria-hidden="true">${ic('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M9.5 5v14"/>')}</span>
      <span class="mac-tool mac-nav" aria-hidden="true">${ic('<path d="M14.5 6.5L9 12l5.5 5.5"/>', 1.8)}${ic('<path d="M9.5 6.5L15 12l-5.5 5.5"/>', 1.8)}</span>
    </div>
    <div class="mac-url" aria-hidden="true">
      ${ic('<rect x="6.5" y="10.5" width="11" height="8.5" rx="1.8" fill="currentColor" stroke="none"/><path d="M8.8 10.5V8.3a3.2 3.2 0 0 1 6.4 0v2.2"/>', 1.7)}
      <span>${host}</span>
      <span class="mac-reload">${ic('<path d="M18.5 12a6.5 6.5 0 1 1-2-4.7"/><path d="M17.5 4.5v3.5H14"/>', 1.6)}</span>
    </div>
    <div class="mac-right" aria-hidden="true">
      <span class="mac-tool">${ic('<path d="M12 3.5v11M8.2 7.2L12 3.5l3.8 3.7"/><path d="M8.5 10.5H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 17 10.5h-1.5"/>')}</span>
      <span class="mac-tool">${ic('<path d="M12 5.5v13M5.5 12h13"/>')}</span>
      <span class="mac-tool">${ic('<rect x="3.5" y="7.5" width="13" height="12" rx="2"/><path d="M7.5 4.5h10a3 3 0 0 1 3 3v9"/>')}</span>
    </div>`;
  bar.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'close') onClose();
    if (act === 'zoom') document.body.classList.toggle('pf-max');
  });
  // as on a Mac, double-clicking the empty title bar does the same as the green button
  bar.addEventListener('dblclick', (e) => {
    if ((e.target as Element).closest('button, a, .mac-url')) return;
    document.body.classList.toggle('pf-max');
  });
  return bar;
}
