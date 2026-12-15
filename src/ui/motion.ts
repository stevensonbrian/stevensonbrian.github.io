/**
 * Small, quiet motion for the portfolio: sections rise into view as they scroll in,
 * the route map draws itself, and stops pop in one after another.
 * Self-contained (no imports) so the static /portfolio/ page can inline it as-is.
 * Does nothing when the visitor prefers reduced motion; without JS nothing is hidden.
 */
export function setupMotion(root: HTMLElement, scroller: Element | null) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  root.classList.add('pf-motion');
  const targets = root.querySelectorAll<HTMLElement>('.pf-pass, .pf-map, .pf-section-head, .pf-panel, .pf-leg, .pf-card');
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.classList.add('in');
      io.unobserve(en.target);
    }
  }, { root: scroller, rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
  targets.forEach((el) => {
    // stagger siblings in a list (legs, cards) a little
    const sib = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
    el.style.setProperty('--rv-d', `${Math.min(sib, 6) * 60}ms`);
    el.classList.add('rv');
    io.observe(el);
  });
  root.querySelectorAll<SVGElement>('.pf-stop').forEach((s, i) => s.style.setProperty('--i', String(i)));
  // anything already on screen when we start should not wait for a scroll event
  requestAnimationFrame(() => {
    const h = (scroller ? scroller.clientHeight : window.innerHeight) * 0.98;
    targets.forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < h && r.bottom > 0) el.classList.add('in'); });
  });
}
