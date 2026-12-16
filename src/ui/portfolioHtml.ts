import { SECTIONS, type Entry, type Profile, type SectionId } from '../content/schema.ts';
import type { Site } from '../content/siteSchema.ts';

/**
 * Pure string renderer for the standard portfolio (no DOM access), shared by
 * the in-cabin overlay, the static /portfolio/ page and the <noscript> fallback.
 *
 * Design: a clean airline-app itinerary. A boarding pass up top, a route line
 * through every stop in date order, then each experience as a "leg" that
 * opens to show its details.
 */
export interface RenderOptions {
  draft: boolean;
  /** Overlay inside the 3D site (adds the "Back to the cabin" control). */
  overlay: boolean;
  /** Base-relative path to the immersive site, for the static page. */
  cabinHref?: string;
  /** Prefix for asset links such as the résumé when rendered from a sub-path. */
  assetBase?: string;
  /** The page's own words, from content/site.yaml. */
  text: Site['portfolio'];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** IATA city codes for the places in the profile; Remote (or any place without a code) gets a dash, an unknown place TBA. */
const CITY_CODES: Record<string, string> = { Houston: 'HOU', Tucson: 'TUS', Scottsdale: 'SCF', Phoenix: 'PHX' };
function cityCode(e: Entry): { code: string; place: string } {
  if (!e.where) return { code: 'TBA', place: 'Location TBA' };
  const city = e.where.split(',')[0].trim();
  return { code: CITY_CODES[city] ?? '—', place: e.where };
}

/** The words for this render (set at the top of portfolioHTML; the renderer is synchronous). */
let T: Site['portfolio'];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const SEASONS: Record<string, number> = { winter: 0, spring: 2, summer: 5, fall: 8, autumn: 8 };
/** Start of a date range as a sortable month number, e.g. "May 2024 – Jul 2024" → 2024*12+4. */
function startOf(when?: string): number {
  if (!when) return Infinity;
  const first = when.split(/[–-]/)[0].trim().toLowerCase();
  const y = Number(first.match(/\d{4}/)?.[0] ?? NaN);
  const m = MONTHS.findIndex((mm) => first.startsWith(mm));
  const s = Object.keys(SEASONS).find((k) => first.startsWith(k));
  return y * 12 + (m >= 0 ? m : s ? SEASONS[s] : 0);
}

/** Parse one date such as "May 2024", "Fall 2026" or "2026" to its first and last month numbers. */
function monthSpan(part: string): [number, number] {
  const t = part.trim().toLowerCase();
  const y = Number(t.match(/\d{4}/)?.[0] ?? NaN);
  const m = MONTHS.findIndex((mm) => t.startsWith(mm));
  if (m >= 0) return [y * 12 + m, y * 12 + m];
  const s = Object.keys(SEASONS).find((k) => t.startsWith(k));
  if (s) return [y * 12 + SEASONS[s], y * 12 + SEASONS[s] + 3];
  return [y * 12, y * 12 + 11];
}

type Status = 'now' | 'scheduled' | 'arrived';
/**
 * From the dates against today: under way, still to come, or finished.
 * "Present" never ends; an entry with no readable date falls back to its title.
 */
function status(e: Entry): Status {
  const parts = (e.when ?? '').split(/\s+[–-]\s+/);
  const start = monthSpan(parts[0])[0];
  const end = parts.length > 1 ? (/present/i.test(parts[1]) ? Infinity : monthSpan(parts[1])[1]) : monthSpan(parts[0])[1];
  if (Number.isNaN(start) || Number.isNaN(end)) return /incoming/i.test(e.title) ? 'scheduled' : 'arrived';
  const d = new Date(), now = d.getFullYear() * 12 + d.getMonth();
  if (now < start) return 'scheduled';
  if (now > end) return 'arrived';
  return 'now';
}

/** A short name for the route labels. */
function shortOrg(org = ''): string {
  const paren = org.match(/\(([^)]+)\)\s*(\w+)?/);
  if (paren) return `${paren[1].replace(/ of the Rockies$/, '')} ${paren[2] ?? ''}`.trim();
  const head = org.split(',')[0].replace(/^The /, '').replace(/ Program$/, '').replace(/ of the Rockies$/, '').trim();
  if (/University of Arizona/.test(head)) return 'UArizona KEYS';
  if (/^Whole Foods/.test(head)) return 'Whole Foods';
  if (/^BYLT/.test(head)) return 'BYLT';
  return head;
}

const slug = (e: Entry) => (e.org ?? e.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

const pointsList = (e: Entry) => (e.points?.length ? `<ul class="pf-points">${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '');
const tagList = (e: Entry) => (e.tags?.length ? `<ul class="pf-tags" aria-label="Tools">${e.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
const linkList = (e: Entry) => (e.links?.length ? `<p class="pf-links">${e.links.map((l) => `<a href="${esc(l.href)}" rel="noopener">${esc(l.label)}</a>`).join(' · ')}</p>` : '');

/** One itinerary leg. Entries with details open on click (a native <details>). */
function leg(e: Entry, o: RenderOptions): string {
  const { code, place } = cityCode(e);
  const st = status(e);
  const head = `
      <span class="pf-code"><b>${esc(code)}</b><span>${esc(place)}</span></span>
      <span class="pf-what"><span class="pf-role">${esc(e.title.replace(/\s*\(incoming\)/i, ''))}</span>${e.org ? `<span class="pf-org">${esc(e.org)}</span>` : ''}</span>
      <span class="pf-when-col"><span class="pf-when">${e.when ? esc(e.when) : ''}</span><span class="pf-status pf-st-${st}">${esc(T.status[st])}</span></span>`;
  const details = [
    e.summary ? `<p>${esc(e.summary)}</p>` : '',
    pointsList(e), tagList(e), linkList(e),
    e.pending ? `<p class="pf-pending">${esc(T.details_coming)}</p>` : '',
    o.draft && e.note ? `<p class="pf-note">Draft note: ${esc(e.note)}</p>` : '',
  ].join('');
  const id = `pf-e-${slug(e)}`;
  return details
    ? `<details class="pf-leg" id="${id}"><summary>${head}<span class="pf-chev" aria-hidden="true"></span></summary><div class="pf-leg-body">${details}</div></details>`
    : `<div class="pf-leg pf-leg-plain" id="${id}"><div class="pf-leg-head">${head}<span class="pf-chev-space" aria-hidden="true"></span></div></div>`;
}

/** Project cards: no city, so a card grid instead of legs. */
function projectCard(e: Entry, o: RenderOptions): string {
  return `
    <article class="pf-card" id="pf-e-${slug(e)}">
      <div class="pf-card-top"><h3>${esc(e.title)}</h3>${e.when ? `<span class="pf-when">${esc(e.when)}</span>` : ''}</div>
      ${e.summary ? `<p>${esc(e.summary)}</p>` : ''}
      ${pointsList(e)}${tagList(e)}${linkList(e)}
      ${e.pending ? `<p class="pf-pending">${esc(T.details_coming)}</p>` : ''}
      ${o.draft && e.note ? `<p class="pf-note">Draft note: ${esc(e.note)}</p>` : ''}
    </article>`;
}

/** The route: every dated stop (research, work, school) in order along one dotted flight path. */
function routeMap(p: Profile): string {
  const stops = [...p.research, ...p.experience, ...p.education]
    .filter((e) => e.when)
    .sort((a, b) => startOf(a.when) - startOf(b.when));
  if (stops.length < 2) return '';
  const W = 1000, pad = 72, H = 200; // pad leaves room for the end labels
  const step = (W - pad * 2) / (stops.length - 1);
  const pts = stops.map((e, i) => ({ e, x: pad + i * step, y: i % 2 ? 70 : 126 }));
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    d += ` Q${((a.x + b.x) / 2).toFixed(1)},${Math.min(a.y, b.y) - 44} ${b.x.toFixed(1)},${b.y}`;
  }
  const nodes = pts.map(({ e, x, y }) => {
    const st = status(e);
    const { code } = cityCode(e);
    const up = y < 100; // labels sit away from the line
    const ly = up ? y - 17 : y + 29, sy = up ? y - 33 : y + 45;
    const year = e.when!.match(/\d{4}/)?.[0] ?? '';
    return `
      <a class="pf-stop pf-st-${st}" href="#pf-e-${slug(e)}" aria-label="${esc(`${e.title}, ${e.org ?? ''}, ${e.when}`)}">
        ${st === 'now' ? `<circle class="pf-pulse" cx="${x.toFixed(1)}" cy="${y}" r="8"/>` : ''}<circle cx="${x.toFixed(1)}" cy="${y}" r="${st === 'now' ? 8 : 6.5}"/>
        <text class="pf-stop-code" x="${x.toFixed(1)}" y="${ly}">${esc(code)}</text>
        <text class="pf-stop-org" x="${x.toFixed(1)}" y="${sy}">${esc(shortOrg(e.org))} · ${year}</text>
      </a>`;
  }).join('');
  return `
    <figure class="pf-map">
      <figcaption><span class="pf-label">${esc(T.map_title)}</span><span class="pf-map-key"><i class="k-arr"></i>${esc(T.status.arrived)} <i class="k-now"></i>${esc(T.status.now)} <i class="k-sch"></i>${esc(T.status.scheduled)}</span></figcaption>
      <div class="pf-map-scroll"><svg viewBox="0 0 ${W} ${H}" style="min-width:${stops.length * 112}px" role="group" aria-label="Every stop so far, in date order">
        <path class="pf-path" d="${d}"/>${nodes}
      </svg></div>
    </figure>`;
}

/** A plain list of fun facts, plus the art from the sketchbook once there is some. */
function funFacts(p: Profile, base: string): string {
  const o = p.offDuty;
  const art = o.art.pieces.length
    ? `<h3 class="pf-sub">${esc(T.fun_facts_art)}</h3><ul class="pf-gallery">${o.art.pieces.map((a) => `
        <li><figure><a href="${esc(base + a.file)}"><img src="${esc(base + a.file)}" alt="${esc(a.title)}" loading="lazy" decoding="async"></a>
          <figcaption><b>${esc(a.title)}</b>${[a.medium, a.year].filter(Boolean).map((t) => ` · ${esc(t!)}`).join('')}</figcaption></figure></li>`).join('')}</ul>`
    : '';
  return `<div class="pf-panel pf-facts"><ul class="pf-points">${o.funFacts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${art}</div>`;
}

function section(id: SectionId, label: string, intro: string, inner: string, p: Profile, o: RenderOptions) {
  const note = o.draft && p.sectionNotes[id] ? `<p class="pf-note">Draft note: ${esc(p.sectionNotes[id]!)}</p>` : '';
  return `
    <section class="pf-section" id="pf-${id}" aria-labelledby="pf-h-${id}">
      <div class="pf-section-head"><h2 id="pf-h-${id}">${label}</h2>${intro ? `<p>${esc(intro)}</p>` : ''}</div>
      ${inner}
      ${note}
    </section>`;
}

/** no résumé file on the site: a note and a button that starts an email asking for a copy */
function resumeAsk(p: Profile): string {
  const mail = p.contact.find((c) => c.href.startsWith('mailto:'));
  if (!mail) return `<p>${esc(T.resume_pending)}</p>`;
  const href = `${mail.href.split('?')[0]}?subject=${encodeURIComponent(T.resume_request_subject)}`;
  return `<p>${esc(T.resume_pending)}</p><p><a class="pf-cta" href="${esc(href)}">${esc(T.resume_request)}</a> <span class="pf-org pf-resume-mail">${esc(mail.value)}</span></p>`;
}

export function portfolioHTML(p: Profile, o: RenderOptions): string {
  const base = o.assetBase ?? '';
  const resumeHref = p.resume.url ? base + p.resume.url : null;
  T = o.text;
  const label = (id: SectionId) => esc(T.sections[id]);
  const legs = (list: Entry[]) => `<div class="pf-legs">${list.map((e) => leg(e, o)).join('')}</div>`;
  const body: Record<SectionId, [string, string]> = {
    about: [T.intros.about, `<div class="pf-panel pf-about">${p.about.map((t) => `<p>${esc(t)}</p>`).join('')}
      <h3 class="pf-sub">${esc(T.interests)}</h3>
      <ul class="pf-tags">${p.interests.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>`],
    experience: [T.intros.experience, legs(p.experience)],
    research: [T.intros.research, legs(p.research)],
    projects: [T.intros.projects, `<div class="pf-cards">${p.projects.map((e) => projectCard(e, o)).join('')}</div>`],
    leadership: [T.intros.leadership, legs(p.leadership)],
    volunteering: [T.intros.volunteering, legs(p.volunteering)],
    skills: [T.intros.skills, `<div class="pf-panel"><dl class="pf-skills">${p.skills.map((g) => `<div><dt>${esc(g.group)}</dt><dd><ul class="pf-tags">${g.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></dd></div>`).join('')}</dl></div>`],
    education: [T.intros.education, legs(p.education)],
    funfacts: [T.intros.funfacts, funFacts(p, base)],
    resume: [T.intros.resume, `<div class="pf-panel">${resumeHref
      ? `<p><a class="pf-cta" href="${esc(resumeHref)}" download>${esc(T.resume_download)}</a>${p.resume.updated ? ` <span class="pf-org">${esc(T.resume_updated)} ${esc(p.resume.updated)}</span>` : ''}</p>`
      : resumeAsk(p)}</div>`],
    contact: [T.intros.contact, `<ul class="pf-panel pf-contact">${p.contact.map((c) => `<li><span>${esc(c.label)}</span><a href="${esc(c.href)}" rel="noopener">${esc(c.value)}</a></li>`).join('')}</ul>`],
  };

  const back = o.overlay
    ? `<button class="pf-back" id="pf-back" type="button"><span aria-hidden="true">←</span> ${esc(T.back_to_cabin)}</button>`
    : `<a class="pf-back" href="${esc(o.cabinHref ?? '../')}"><span aria-hidden="true">✈</span> ${esc(T.enter_cabin)}</a>`;
  const edu = p.education[0];
  const R = T.route;
  const stop = (s: Site['portfolio']['route']['from']) => `<div><span class="pf-label">${esc(s.label)}</span><b>${esc(s.code)}</b><span>${esc(s.city)}</span></div>`;

  return `
    <a class="pf-skip" href="#pf-main">${esc(T.skip_link)}</a>
    <header class="pf-top">
      <div class="pf-top-left">${back}<span class="pf-top-name" aria-hidden="true">${esc(p.name)}</span></div>
      <nav class="pf-side" aria-label="Portfolio sections">
        <ol>${SECTIONS.map((s) => `<li><a href="#pf-${s.id}" data-section="${s.id}">${label(s.id)}</a></li>`).join('')}</ol>
      </nav>
    </header>
    <div class="pf-wrap" id="pf-main" tabindex="-1">
      <div class="pf-hero">
        <div class="pf-pass">
          <div class="pf-pass-main">
            <p class="pf-label">${esc(T.passenger)}</p>
            <h1 id="pf-name">${esc(p.name)}</h1>
            <p class="pf-headline">${esc(p.headline)}</p>
            ${p.subheadline ? `<p class="pf-subheadline">${esc(p.subheadline)}</p>` : ''}
            <div class="pf-route" role="img" aria-label="${esc(`${R.from.city} to ${R.to.city} via ${R.via.city}, ${T.seat_label.toLowerCase()} ${T.seat}`)}">
              ${stop(R.from)}
              <div class="pf-route-line"></div>
              ${stop(R.via)}
              <div class="pf-route-line"></div>
              ${stop(R.to)}
            </div>
          </div>
          <div class="pf-pass-stub" aria-hidden="true">
            <div><span class="pf-label">${esc(T.seat_label)}</span><b>${esc(T.seat)}</b></div>
            ${edu ? `<div><span class="pf-label">${esc(T.gate_label)}</span><b class="pf-gate">${esc(edu.org ?? '')}</b><span class="pf-stub-sub">${esc(edu.when ?? '')}</span></div>` : ''}
            <span class="pf-code2d"></span>
          </div>
        </div>
        ${o.draft ? `<p class="pf-note pf-draft-banner">Draft: placeholder content awaiting the résumé. Nothing here is invented, and gaps are marked.</p>` : ''}
        ${routeMap(p)}
      </div>
      ${SECTIONS.map((s) => section(s.id, label(s.id), body[s.id][0], body[s.id][1], p, o)).join('')}
      <footer class="pf-foot"><p>${esc(p.name)}${T.footer ? ` · ${esc(T.footer)}` : ''}</p>${T.footer_2 ? `<p>${esc(T.footer_2)}</p>` : ''}<p class="pf-legal">© ${new Date().getFullYear()} ${esc(p.name)} · <a href="${esc(base)}notes/">${esc(T.notes_link)}</a></p></footer>
    </div>`;
}
