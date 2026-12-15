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
