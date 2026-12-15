import { SECTIONS, type Entry, type Profile, type SectionId } from '../content/profile.ts';

/**
 * Pure string renderer for the standard portfolio (no DOM access), shared by
 * the in-cabin overlay, the static /portfolio/ page and the <noscript> fallback.
 */
export interface RenderOptions {
  draft: boolean;
  /** Overlay inside the 3D site (adds the "Back to the cabin" control). */
  overlay: boolean;
  /** Base-relative path to the immersive site, for the static page. */
  cabinHref?: string;
  /** Prefix for asset links such as the résumé when rendered from a sub-path. */
  assetBase?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function entries(list: Entry[], o: RenderOptions): string {
  const dated = list.some((e) => e.when);
  return `<div class="pf-list${dated ? '' : ' pf-undated'}">${list.map((e) => entry(e, o)).join('')}</div>`;
}

function entry(e: Entry, o: RenderOptions): string {
  const meta = [e.org, e.where].filter(Boolean).map((s) => esc(s!)).join(' · ');
  return `
    <article class="pf-item">
      <div class="pf-when">${e.when ? esc(e.when) : ''}</div>
      <div class="pf-body">
        <h3>${esc(e.title)}</h3>
        ${meta ? `<p class="pf-meta">${meta}</p>` : ''}
        ${e.summary ? `<p>${esc(e.summary)}</p>` : ''}
        ${e.points?.length ? `<ul class="pf-points">${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        ${e.tags?.length ? `<ul class="pf-tags" aria-label="Tools">${e.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
        ${e.links?.length ? `<p class="pf-links">${e.links.map((l) => `<a href="${esc(l.href)}" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p>` : ''}
        ${e.pending ? `<p class="pf-pending">Details coming soon.</p>` : ''}
        ${o.draft && e.note ? `<p class="pf-note">Draft note: ${esc(e.note)}</p>` : ''}
      </div>
    </article>`;
}

function section(id: SectionId, label: string, inner: string, p: Profile, o: RenderOptions) {
  const note = o.draft && p.sectionNotes[id] ? `<p class="pf-note">Draft note: ${esc(p.sectionNotes[id]!)}</p>` : '';
  return `
    <section class="pf-section" id="pf-${id}" aria-labelledby="pf-h-${id}">
      <h2 id="pf-h-${id}">${label}</h2>
      ${inner}
      ${note}
    </section>`;
}

export function portfolioHTML(p: Profile, o: RenderOptions): string {
  const base = o.assetBase ?? '';
  const resumeHref = p.resume.url ? base + p.resume.url : null;
  const label = (id: SectionId) => SECTIONS.find((s) => s.id === id)!.label;
  const body: Record<SectionId, string> = {
    about: `${p.about.map((t) => `<p>${esc(t)}</p>`).join('')}
      <h3 class="pf-sub">Interests</h3>
      <ul class="pf-tags pf-tags-soft">${p.interests.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`,
    experience: entries(p.experience, o),
    research: entries(p.research, o),
    projects: entries(p.projects, o),
    skills: `<dl class="pf-skills">${p.skills.map((g) => `<dt>${esc(g.group)}</dt><dd><ul class="pf-tags">${g.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd>`).join('')}</dl>`,
    education: entries(p.education, o),
    resume: resumeHref
      ? `<p><a class="pf-cta" href="${esc(resumeHref)}" download>Download résumé (PDF)</a>${p.resume.updated ? ` <span class="pf-meta">Updated ${esc(p.resume.updated)}</span>` : ''}</p>`
      : `<p class="pf-pending">A PDF résumé will be available here soon.</p>`,
    contact: `<ul class="pf-contact">${p.contact.map((c) => `<li><span>${esc(c.label)}</span><a href="${esc(c.href)}" rel="noopener">${esc(c.value)}</a></li>`).join('')}</ul>`,
  };

  const top = o.overlay
    ? `<button class="link pf-back" id="pf-back" type="button"><span aria-hidden="true">←</span> Back to the cabin</button>`
    : `<a class="link pf-back" href="${esc(o.cabinHref ?? '../')}"><span aria-hidden="true">✈</span> Enter the cabin</a>`;

  return `
    <a class="pf-skip" href="#pf-main">Skip to content</a>
    <div class="pf-top">
      ${top}
      <span class="pf-top-name" aria-hidden="true">${esc(p.name)}</span>
      ${resumeHref ? `<a class="link" href="${esc(resumeHref)}" download>Résumé PDF</a>` : '<span></span>'}
    </div>
    <div class="pf-shell">
      <nav class="pf-side" aria-label="Portfolio sections">
        <ol>${SECTIONS.map((s) => `<li><a href="#pf-${s.id}" data-section="${s.id}">${s.label}</a></li>`).join('')}</ol>
      </nav>
      <div class="pf-wrap" id="pf-main" tabindex="-1">
        <header class="pf-hero">
          <p class="pf-kicker"><span>IAH</span><span class="pf-dash" aria-hidden="true"></span><span>LHR</span><span class="pf-seat">Seat 10A</span></p>
          <h1 id="pf-name">${esc(p.name)}</h1>
          <p class="pf-headline">${esc(p.headline)}</p>
          ${o.draft ? `<p class="pf-note pf-draft-banner">Draft: placeholder content awaiting the résumé. Nothing here is invented, and gaps are marked.</p>` : ''}
        </header>
        ${SECTIONS.map((s) => section(s.id, label(s.id), body[s.id], p, o)).join('')}
        <footer class="pf-foot"><p>${esc(p.name)} · Made with TypeScript, Three.js and GLSL.</p></footer>
      </div>
    </div>`;
}
