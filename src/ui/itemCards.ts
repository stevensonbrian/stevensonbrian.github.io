import type { Profile, Entry } from '../content/profile';
import { site } from '../content/site';
import { renderIsland } from '../scene/islandScene';

const C = site.cards;

/**
 * Cards for the things in the seat pocket. Every line of text comes from the
 * profile (content/profile.ts); the cards only frame it as travel documents.
 */
export type CardId = 'passport' | 'ticket' | 'notebook' | 'safetyCard' | 'sketchbook' | 'guidebook' | 'meal' | 'carryOn';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const shortOrg = (org = '') => org.split(',')[0].trim();
const sectionFor: Record<CardId, { hash: string; label: string }> = {
  passport: { hash: '#pf-contact', label: C.passport.link },
  ticket: { hash: '#pf-education', label: C.boarding_pass.link },
  notebook: { hash: '#pf-projects', label: C.notebook.link },
  safetyCard: { hash: '#pf-skills', label: C.safety_card.link },
  sketchbook: { hash: '#pf-funfacts', label: C.sketchbook.link },
  guidebook: { hash: '#pf-funfacts', label: C.guidebook.link },
  meal: { hash: '#pf-funfacts', label: C.menu.link },
  carryOn: { hash: '#pf-funfacts', label: C.carry_on.link },
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** sortable start of a date range like "Sep 2026 – Present" or "Summer 2027" */
const startOf = (when = '') => {
  const y = Number(when.match(/\d{4}/)?.[0] ?? 0);
  const m = MONTHS.indexOf(when.slice(0, 3).toLowerCase());
  const season = /spring/i.test(when) ? 3 : /summer/i.test(when) ? 6 : /fall|autumn/i.test(when) ? 9 : 0;
  return y * 12 + (m >= 0 ? m : season);
};

// ---------------------------------------------------------------- entry stamps
type StampKind = 'research' | 'retail' | 'intern';
/** a stamp-sized name: an acronym or lab in brackets wins ("RISE Lab", "Everitt Lab"), else the part before " - " */
function stampName(org = '') {
  const m = org.match(/\(([^)]+)\)\s*(.*)$/);
  if (m) { const inner = m[1].replace(/\s+of the .*$/i, ''); return inner.length <= 6 ? `${inner} ${m[2]}`.trim() : inner; }
  return org.split(/\s+[-–]\s+/)[0].split(',')[0].trim();
}
const CODES: Record<string, string> = { Houston: 'HOU', Tucson: 'TUS', Scottsdale: 'SCF', Phoenix: 'PHX' };
const placeCode = (where?: string) => (!where ? 'TBA' : /remote/i.test(where) ? 'REMOTE' : CODES[where.split(',')[0].trim()] ?? where.slice(0, 3).toUpperCase());
const dateWord = (s?: string) => (s ?? '').trim().toUpperCase();
/**
 * Worn ink: the edges wobble a little and the ink thins in patches and drops out in specks,
 * as a rubber stamp leaves it. Three seeds so no two stamps wear the same way.
 */
const INK_DEFS = `<svg class="ink-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>${[3, 11, 23].map((seed, i) => `
  <filter id="ink${i}" x="-4%" y="-4%" width="108%" height="108%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="${seed}" result="grain"/>
    <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" xChannelSelector="R" yChannelSelector="G" result="wobble"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="3" seed="${seed + 5}" result="patch"/>
    <feColorMatrix in="patch" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.6 0 0 0 2.15" result="thin"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="${seed + 9}" result="speck"/>
    <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -9 0 0 0 6.7" result="specks"/>
    <feComposite in="wobble" in2="thin" operator="in" result="a"/>
    <feComposite in="a" in2="specks" operator="in"/>
  </filter>`).join('')}</defs></svg>`;

interface StampText { name: string; label: string; code: string; place: string; from: string; to: string }
/** fit text to a length: shrink the spacing (and glyphs) only when it would run over */
const fit = (s: string, size: number, max: number) => (s.length * size * 0.5 > max ? ` textLength="${max}" lengthAdjust="spacingAndGlyphs"` : '');
const plane = (x: number, y: number, sc = 1) => `<path transform="translate(${x} ${y}) scale(${sc})" d="M-1 -7h2l1 5 6 3v2l-6-1-.5 4 2 1.5v1.2L0 8l-2.5.7v-1.2l2-1.5L-1 2l-6 1V1l6-3z" fill="currentColor"/>`;

function stampSVG(kind: StampKind, i: number, t: StampText): string {
  const f = `filter="url(#ink${i % 3})"`;
  const big = t.code.length > 3 ? 17 : 26;
  const dates = t.to ? `${t.from} – ${t.to}` : t.from;
  if (kind === 'research') {
    // round entry stamp: double ring, the lab around the top, the kind and place around the bottom
    const top = t.name.toUpperCase(), bottom = `${t.label} · ${t.place}`.toUpperCase();
    return `<svg class="stamp-svg" viewBox="0 0 150 150" width="134" height="134" aria-hidden="true" focusable="false"><g ${f}>
      <circle cx="75" cy="75" r="70" fill="none" stroke="currentColor" stroke-width="3.2"/>
      <circle cx="75" cy="75" r="65" fill="none" stroke="currentColor" stroke-width="1.1"/>
      <circle cx="75" cy="75" r="41" fill="none" stroke="currentColor" stroke-width="1.4"/>
      <path id="st${i}" d="M 22 75 A 53 53 0 0 1 128 75" fill="none"/>
      <path id="sb${i}" d="M 16 75 A 59 59 0 0 0 134 75" fill="none"/>
      <text class="st-arc"><textPath href="#st${i}" startOffset="50%" text-anchor="middle"${fit(top, 12, 150)}>${esc(top)}</textPath></text>
      <text class="st-arc st-arc-sm"><textPath href="#sb${i}" startOffset="50%" text-anchor="middle"${fit(bottom, 9.5, 160)}>${esc(bottom)}</textPath></text>
      <text class="st-code" x="75" y="${t.code.length > 3 ? 80 : 84}" text-anchor="middle" font-size="${big}">${esc(t.code)}</text>
      <text class="st-date" x="75" y="100" text-anchor="middle"${fit(t.from, 8.5, 64)}>${esc(t.from)}</text>
      ${plane(75, 52, 0.9)}
      <circle cx="18" cy="75" r="2.2" fill="currentColor"/><circle cx="132" cy="75" r="2.2" fill="currentColor"/>
    </g></svg>`;
  }
  if (kind === 'retail') {
    // rectangular admission stamp with clipped corners and ruled bands
    return `<svg class="stamp-svg" viewBox="0 0 190 126" width="170" height="113" aria-hidden="true" focusable="false"><g ${f}>
      <path d="M12 3H178L187 12V114L178 123H12L3 114V12Z" fill="none" stroke="currentColor" stroke-width="3.2"/>
      <path d="M14 9H176L181 14V112L176 117H14L9 112V14Z" fill="none" stroke="currentColor" stroke-width="1"/>
      <text class="st-small" x="95" y="25" text-anchor="middle">${esc(`ADMITTED · ${t.label}`.toUpperCase())}</text>
      <line x1="16" y1="32" x2="174" y2="32" stroke="currentColor" stroke-width="1.3"/>
      ${plane(t.code.length > 3 ? 46 : 66, 50, 1.05)}
      <text class="st-code" x="${t.code.length > 3 ? 104 : 106}" y="${t.code.length > 3 ? 57 : 60}" text-anchor="middle" font-size="${big}">${esc(t.code)}</text>
      <text class="st-name" x="95" y="80" text-anchor="middle"${fit(t.name.toUpperCase(), 13, 150)}>${esc(t.name.toUpperCase())}</text>
      <line x1="16" y1="89" x2="174" y2="89" stroke="currentColor" stroke-width="1.3"/>
      <text class="st-date" x="95" y="106" text-anchor="middle"${fit(dates, 11, 150)}>${esc(dates)}</text>
    </g></svg>`;
  }
  // internship: a rounded "arrival" stamp with notched ends
  return `<svg class="stamp-svg" viewBox="0 0 190 104" width="170" height="93" aria-hidden="true" focusable="false"><g ${f}>
    <rect x="3" y="3" width="184" height="98" rx="26" fill="none" stroke="currentColor" stroke-width="3.2"/>
    <rect x="10" y="10" width="170" height="84" rx="20" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="3 2.4"/>
    <text class="st-small" x="95" y="28" text-anchor="middle">${esc(`ARRIVAL · ${t.label}`.toUpperCase())}</text>
    <text class="st-name st-name-lg" x="95" y="56" text-anchor="middle"${fit(t.name.toUpperCase(), 20, 150)}>${esc(t.name.toUpperCase())}</text>
    ${plane(26, 76, 0.8)} ${plane(164, 76, 0.8)}
    <text class="st-date" x="95" y="80" text-anchor="middle"${fit(dates, 11, 100)}>${esc(dates)}</text>
  </g></svg>`;
}

function passport(p: Profile): string {
  const [given, ...rest] = p.name.split(' ');
  const surname = rest.join(' ');
  const edu = p.education[0];
  const lang = p.skills.find((s) => s.group === 'Languages');
  // machine-readable-zone styling only: name line, then filler (no document number or country code)
  const mrz = esc(`P<<${surname.toUpperCase()}<<${given.toUpperCase()}`.padEnd(44, '<')) + '<br>' + esc('<'.repeat(44));
  // one stamp design per kind of entry (internship, research, retail), scattered over the
  // page in date order, the way real entry stamps collect
  const kindOf = (e: Entry, research: boolean) => (research ? { id: 'research', label: C.passport.stamp_research }
    : /\bintern/i.test(e.title) ? { id: 'intern', label: C.passport.stamp_internship } : { id: 'retail', label: C.passport.stamp_retail });
  const entries = [...p.research.map((e) => ({ e, k: kindOf(e, true) })), ...p.experience.map((e) => ({ e, k: kindOf(e, false) }))]
    .sort((x, y) => startOf(x.e.when) - startOf(y.e.when));
  const jit = [[-4, 4, -7], [6, -2, 5], [2, 8, 3], [-4, -6, -4], [6, 6, 8], [-6, 2, -2], [4, -6, 6], [-2, 6, -8], [6, 0, 2], [-6, -4, 4]];
  const just = ['start', 'end', 'center', 'end', 'start', 'center', 'end', 'start', 'center', 'end'];
  const stamps = entries.map(({ e, k }, i) => {
    const [x, y, r] = jit[i % jit.length];
    const full = [e.org, e.where, e.when, /incoming/i.test(e.title) ? 'Incoming' : ''].filter(Boolean).join(', ');
    return `
      <li class="stamp stamp-${k.id}" style="--x:${x}px;--y:${y}px;--tilt:${r}deg;justify-self:${just[i % just.length]}" aria-label="${esc(`${k.label}: ${full}`)}">
        ${stampSVG(k.id as StampKind, i, {
          name: stampName(e.org), label: k.label, code: placeCode(e.where), place: e.where ?? '',
          from: dateWord(e.when?.split('–')[0]), to: /incoming/i.test(e.title) ? 'INCOMING' : dateWord(e.when?.split('–')[1]),
        })}
      </li>`;
  }).join('');
  return `
  <div class="pp-spread">
    <section class="pp-page pp-data" aria-label="Data page">
      <p class="pp-kicker">${esc(C.passport.kicker)}</p>
      <h2 id="card-title" class="pp-sr">Passport of ${esc(p.name)}</h2>
      <dl class="pp-fields">
        <div class="pp-big"><dt>${esc(C.passport.surname)}</dt><dd>${esc(surname.toUpperCase())}</dd></div>
        <div class="pp-big"><dt>${esc(C.passport.given_names)}</dt><dd>${esc(given.toUpperCase())}</dd></div>
        ${edu ? `<div><dt>${esc(C.passport.field)}</dt><dd class="pp-caps">${esc(edu.title)}</dd></div>
        <div><dt>${esc(C.passport.institution)}</dt><dd class="pp-caps">${esc([edu.org, edu.where].filter(Boolean).join(', '))}</dd></div>` : ''}
        ${p.contact.map((c) => `<div><dt>${esc(c.label)}</dt><dd><a href="${esc(c.href)}"${c.href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(c.value)}</a></dd></div>`).join('')}
        ${lang ? `<div><dt>${esc(C.passport.languages)}</dt><dd class="pp-caps">${lang.items.map(esc).join(' · ')}</dd></div>` : ''}
      </dl>
      <p class="pp-mrz" aria-hidden="true">${mrz}</p>
    </section>
    <section class="pp-page pp-visas" aria-label="${esc(C.passport.entries)}">
      <p class="pp-kicker">${esc(C.passport.entries)}</p>
      ${INK_DEFS}
      <ul class="stamps">${stamps}</ul>
    </section>
  </div>`;
}

function ticket(p: Profile): string {
  const edu = p.education[0];
  const next = p.experience[0];
  const [from, to] = (edu?.when ?? '').split(/\s+[–-]\s+/);
  const surname = p.name.split(' ').slice(1).join(' ').toUpperCase();
  const given = p.name.split(' ')[0].toUpperCase();
  const pts = edu?.points ?? [];
  return `
  <div class="bp">
    <section class="bp-main">
      <header class="bp-head"><span>${esc(C.boarding_pass.title)}</span><span>${esc(edu?.org ?? '')}</span></header>
      <div class="bp-row bp-who">
        <div><span class="bp-l">${esc(C.boarding_pass.passenger)}</span><span class="bp-v">${esc(surname)} / ${esc(given)}</span></div>
        <div><span class="bp-l">${esc(C.boarding_pass.seat)}</span><span class="bp-v">${esc(site.portfolio.seat)}</span></div>
      </div>
      <div class="bp-route">
        <div><span class="bp-l">${esc(C.boarding_pass.departed)}</span><span class="bp-big">${esc(from ?? '')}</span></div>
        <span class="bp-arrow" aria-hidden="true">&#9992;</span>
        <div><span class="bp-l">${esc(C.boarding_pass.arrives)}</span><span class="bp-big">${esc(to ?? '')}</span></div>
      </div>
      <h2 id="card-title" class="bp-title">${esc(edu?.title ?? 'Education')}</h2>
      <p class="bp-sub">${esc([edu?.org, edu?.where].filter(Boolean).join(' · '))}</p>
      <ul class="bp-notes">${pts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>
    <aside class="bp-stub" aria-label="${esc(C.boarding_pass.connecting)}">
      <span class="bp-l">${esc(C.boarding_pass.connecting)}</span>
      ${next ? `<span class="bp-v">${esc(next.org ?? '')}</span>
      <span class="bp-s">${esc(next.title)}</span>
      <span class="bp-s">${esc(next.when ?? '')}</span>` : ''}
      <span class="bp-barcode" aria-hidden="true"></span>
    </aside>
  </div>`;
}

/** The handwriting fonts have no Greek, so symbols such as Ψ/Δ get a matching italic instead of a random fallback. */
const ink = (t: string) => esc(t).replace(/[\u0370-\u03ff]+/g, (g) => `<span class="nb-greek">${g}</span>`);

function noteEntry(e: Entry): string {
  return `
    <article class="nb-entry">
      <h3>${esc(e.title)}${e.when ? ` <span class="nb-when">${esc(e.when)}</span>` : ''}</h3>
      ${e.org ? `<p class="nb-org">${esc(e.org)}</p>` : ''}
      ${e.summary ? `<p>${ink(e.summary)}</p>` : ''}
      ${e.points?.length ? `<ul>${e.points.map((t) => `<li>${ink(t)}</li>`).join('')}</ul>` : ''}
      ${e.tags?.length ? `<p class="nb-tags">${e.tags.map(esc).join(' · ')}</p>` : ''}
    </article>`;
}

function notebook(p: Profile): string {
  return `
  <div class="nb">
    <section class="nb-page">
      <h2 id="card-title" class="nb-h">${esc(C.notebook.projects)}</h2>
      ${p.projects.map(noteEntry).join('')}
    </section>
    <section class="nb-page">
      <h2 class="nb-h">${esc(C.notebook.research)}</h2>
      ${p.research.map(noteEntry).join('')}
    </section>
  </div>`;
}

// pictograms shared with the card in the seat pocket: seatbelt, oxygen mask, brace, life vest, exit, no smoking
const SC_ICONS = [
  '<path d="M4 14q3 13 14 13M36 14q-3 13-14 13" stroke="#6b7280" stroke-width="5" fill="none"/><rect x="16" y="22" width="9" height="9" rx="1.5" fill="none" stroke="#9aa0a8" stroke-width="2.4"/><path d="M11 8h8m-3-3 3 3-3 3" stroke="#2f8f4e" stroke-width="2" fill="none"/>',
  '<path d="M20 2v10" stroke="#8a8f98" stroke-width="1.3"/><ellipse cx="20" cy="16" rx="7" ry="5" fill="#f2c230"/><rect x="25" y="22" width="6" height="9" fill="#9fd36b"/><circle cx="11" cy="22" r="4" fill="#e2b48f"/><path d="M11 28l-1 7h8" stroke="#2f5d9e" stroke-width="5" stroke-linecap="round" fill="none"/>',
  '<rect x="31" y="6" width="6" height="28" fill="#c9cfd8"/><circle cx="25" cy="16" r="4" fill="#e2b48f"/><path d="M21 18 10 27l10 2 1 7" stroke="#2f5d9e" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M17 20l7-7" stroke="#e2b48f" stroke-width="2.5"/>',
  '<path d="M10 6h7l2 9-2 17H9L7 15zM23 6h7l3 9-2 17h-8l-2-17z" fill="#f2c230"/><path d="M8 24h25" stroke="#2b2f38" stroke-width="1.5"/><rect x="33" y="20" width="4" height="8" fill="#d9443b"/>',
  '<rect x="24" y="4" width="13" height="28" fill="#2f8f4e"/><rect x="27" y="7" width="7" height="22" fill="#fff"/><circle cx="13" cy="9" r="3.3" fill="#2f8f4e"/><path d="M13 14l-2 9 6 8M11 23l-6 7M12 16l7 3" stroke="#2f8f4e" stroke-width="3.6" stroke-linecap="round" fill="none"/><path d="M3 36h22m-4-3 4 3-4 3" stroke="#2f8f4e" stroke-width="2" fill="none"/>',
  '<rect x="9" y="17" width="17" height="5" fill="#fff" stroke="#c4bcaa" stroke-width=".6"/><rect x="26" y="17" width="5" height="5" fill="#e09a4a"/><circle cx="20" cy="19.5" r="13" fill="none" stroke="#d9443b" stroke-width="3.2"/><path d="M10.8 10.3l18.4 18.4" stroke="#d9443b" stroke-width="3.2"/>',
];
const SC_ACCENT = ['#1f3557', '#c8102e', '#2f8f4e', '#e0a526', '#2f5d9e', '#7a4fa8'];
const SC_PLANE = '<svg class="sc-plane" viewBox="0 0 200 24" aria-hidden="true"><ellipse cx="100" cy="12" rx="92" ry="5" fill="#1f3557"/><rect x="80" y="1" width="14" height="22" rx="2" fill="#1f3557"/><rect x="172" y="5" width="7" height="14" rx="1.5" fill="#1f3557"/>'
  + [30, 62, 122, 160].map((x) => `<rect x="${x}" y="3.5" width="5" height="3" fill="#3fbf6a"/><rect x="${x}" y="17.5" width="5" height="3" fill="#3fbf6a"/>`).join('') + '</svg>';

function safetyCard(p: Profile): string {
  const groups = p.skills.filter((s) => s.group !== 'Languages');
  return `
  <div class="sc">
    <header class="sc-head">
      <svg class="sc-logo" viewBox="0 0 48 24" aria-hidden="true"><path d="M2 12l18-1.5L26 2h3l-3 8.5h9l3-4h2l-1 5.5 1 5.5h-2l-3-4h-9l3 8.5h-3l-6-8.5L2 12z" fill="#fff"/></svg>
      <div>
        <h2 id="card-title">${esc(C.safety_card.title)}</h2>
        <p>${esc(C.safety_card.subtitle)}</p>
      </div>
    </header>
    <ol class="sc-grid">
      ${groups.map((g, i) => `
        <li class="sc-panel" style="--ac:${SC_ACCENT[i % SC_ACCENT.length]}">
          <div class="sc-top"><span class="sc-num">${i + 1}</span><svg class="sc-icon" viewBox="0 0 40 40" aria-hidden="true">${SC_ICONS[i % SC_ICONS.length]}</svg></div>
          <h3>${esc(g.group)}</h3>
          <ul>${g.items.map((it) => `<li>${esc(it)}</li>`).join('')}</ul>
        </li>`).join('')}
    </ol>
    <footer class="sc-foot">${SC_PLANE}<p>${esc(C.safety_card.footer)}</p></footer>
  </div>`;
}

// ---------------------------------------------------------------- the seat to the right (off duty)
function sketchbook(p: Profile): string {
  const a = p.offDuty.art;
  const pieces = a.pieces.length
    ? `<ul class="sk-grid">${a.pieces.map((x) => `
        <li><figure><a href="${esc(x.file)}" target="_blank" rel="noopener"><img src="${esc(x.file)}" alt="${esc(x.title)}" loading="lazy" decoding="async"></a>
          <figcaption>${esc(x.title)}${[x.medium, x.year].filter(Boolean).map((t) => ` · ${esc(t!)}`).join('')}</figcaption></figure></li>`).join('')}</ul>`
    : `<p class="sk-empty">${esc(C.sketchbook.empty)}</p>`;
  return `
  <div class="sk">
    <div class="sk-wire" aria-hidden="true"></div>
    <section class="sk-page">
      <h2 id="card-title">${esc(C.sketchbook.title)}</h2>
      ${a.summary ? `<p class="sk-sum">${esc(a.summary)}</p>` : ''}
      ${a.media.length ? `<ul class="sk-media">${a.media.map((m, i) => `<li style="--sw:${['#d9534f', '#f0ad4e', '#5cb85c', '#3d7fd9', '#9b59b6'][i % 5]}">${esc(m)}</li>`).join('')}</ul>` : ''}
      ${pieces}
    </section>
  </div>`;
}

/** Fill the guidebook's picture slot with the painted pixel scene (rendered once, then reused). */
let islandArt: HTMLCanvasElement | null = null;
function paintGuidebook(root: HTMLElement) {
  const slot = root.querySelector<HTMLElement>('.gb-photo');
  if (!slot) return;
  islandArt ??= renderIsland(260, 120, 7, 0.3);
  const c = document.createElement('canvas');
  c.width = islandArt.width; c.height = islandArt.height;
  c.getContext('2d')!.drawImage(islandArt, 0, 0);
  c.setAttribute('aria-hidden', 'true');
  slot.prepend(c);
}

function guidebook(p: Profile): string {
  const g = p.offDuty.philippines;
  return `
  <div class="gb">
    <header class="gb-photo">
      <div class="gb-title">
        <p class="gb-kicker">${esc(C.guidebook.kicker)}</p>
        <h2 id="card-title">${esc(g.title)}</h2>
        ${g.place ? `<p class="gb-place">${esc(g.place)}</p>` : ''}
      </div>
    </header>
    <div class="gb-ribbon" aria-hidden="true"><i></i></div>
    <ol class="gb-notes">${g.points.map((t) => `<li><span>${esc(t)}</span></li>`).join('')}</ol>
  </div>`;
}

function menu(p: Profile): string {
  const f = p.offDuty.food;
  return `
  <div class="mn">
    <p class="mn-kicker">${esc(C.menu.kicker)}</p>
    <h2 id="card-title">${esc(C.menu.title)}</h2>
    ${f.summary ? `<p class="mn-sum">${esc(f.summary)}</p>` : ''}
    <dl class="mn-list">${f.menu.map((m) => `<div><dt>${esc(m.course)}</dt><dd>${esc(m.dish)}</dd></div>`).join('')}</dl>
  </div>`;
}

function carryOn(p: Profile): string {
  // a leather luggage tag on a strap, with the address card behind its little window
  const a = p.offDuty.active;
  return `
  <div class="co">
    <span class="co-strap" aria-hidden="true"></span>
    <div class="co-leather">
      <span class="co-slot" aria-hidden="true"></span>
      <p class="co-tag">${esc(C.carry_on.tag)}</p>
      <h2 id="card-title">${esc(C.carry_on.title)}</h2>
      <div class="co-window">
        <div class="co-card">
          <p class="co-field"><span>${esc(C.carry_on.name_label)}</span><b>${esc(p.name)}</b></p>
          <p class="co-field co-field-list"><span>${esc(C.carry_on.list_label)}</span></p>
          ${a.summary ? `<p class="co-sum">${esc(a.summary)}</p>` : ''}
          <ul class="co-list">${a.items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        </div>
      </div>
    </div>
  </div>`;
}

const RENDER: Record<CardId, (p: Profile) => string> = { passport, ticket, notebook, safetyCard, sketchbook, guidebook, meal: menu, carryOn };

export interface CardHost {
  /** called when the card closes (focus has been restored by then) */
  onClose(): void;
  /** open the standard portfolio at a section hash */
  openPortfolio(hash: string): void;
  setBackgroundInert(on: boolean): void;
}

export class ItemCards {
  private layer: HTMLDivElement;
  private body: HTMLDivElement;
  private more: HTMLAnchorElement;
  private current: CardId | null = null;
  private returnFocus: HTMLElement | null = null;

  constructor(private profile: Profile, private host: CardHost) {
    const layer = document.createElement('div');
    layer.id = 'item-card';
    layer.className = 'card-layer';
    layer.hidden = true;
    layer.innerHTML = `
      <div class="card-backdrop" data-close></div>
      <div class="card-frame" role="dialog" aria-modal="true" aria-labelledby="card-title" tabindex="-1">
        <div class="card-body"></div>
        <div class="card-actions">
          <a class="link card-more" href="portfolio/">${esc(C.see_in_portfolio)}</a>
          <button class="link card-close" type="button" data-close>${esc(C.close)}</button>
        </div>
      </div>`;
    document.body.appendChild(layer);
    this.layer = layer;
    this.body = layer.querySelector('.card-body')!;
    this.more = layer.querySelector('.card-more')!;
    layer.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-close]')) this.close();
    });
    this.more.addEventListener('click', (e) => {
      const me = e as MouseEvent;
      if (me.metaKey || me.ctrlKey || me.shiftKey || me.button !== 0) return;
      e.preventDefault();
      const id = this.current;
      this.close(false);
      if (id) this.host.openPortfolio(sectionFor[id].hash);
    });
    layer.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close(); }
    });
  }

  get isOpen() { return this.current !== null; }

  open(id: CardId) {
    if (!this.current) this.returnFocus = document.activeElement as HTMLElement | null;
    this.current = id;
    this.body.innerHTML = RENDER[id](this.profile);
    paintGuidebook(this.body);
    this.layer.dataset.card = id;
    const s = sectionFor[id];
    this.more.href = `portfolio/${s.hash}`;
    this.more.textContent = `${s.label} ${C.see_in_portfolio}`;
    this.host.setBackgroundInert(true);
    this.layer.hidden = false;
    requestAnimationFrame(() => this.layer.classList.add('open'));
    const frame = this.layer.querySelector<HTMLElement>('.card-frame')!;
    frame.scrollTop = 0;
    frame.focus({ preventScroll: true });
  }

  close(restore = true) {
    if (!this.current) return;
    this.current = null;
    this.layer.classList.remove('open');
    this.host.setBackgroundInert(false);
    setTimeout(() => { if (!this.current) this.layer.hidden = true; }, 260);
    const back = this.returnFocus;
    this.returnFocus = null;
    if (restore && back && back !== document.body && document.contains(back)) back.focus({ preventScroll: true });
    this.host.onClose();
  }
}
