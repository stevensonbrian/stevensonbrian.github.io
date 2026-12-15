import type { Profile, Entry } from '../content/profile';
import { site } from '../content/site';

const C = site.cards;

/**
 * Cards for the things in the seat pocket. Every line of text comes from the
 * profile (content/profile.ts); the cards only frame it as travel documents.
 */
export type CardId = 'passport' | 'ticket' | 'notebook' | 'safetyCard';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const shortOrg = (org = '') => org.split(',')[0].trim();
const sectionFor: Record<CardId, { hash: string; label: string }> = {
  passport: { hash: '#pf-contact', label: C.passport.link },
  ticket: { hash: '#pf-education', label: C.boarding_pass.link },
  notebook: { hash: '#pf-projects', label: C.notebook.link },
  safetyCard: { hash: '#pf-skills', label: C.safety_card.link },
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** sortable start of a date range like "Sep 2026 – Present" or "Summer 2027" */
const startOf = (when = '') => {
  const y = Number(when.match(/\d{4}/)?.[0] ?? 0);
  const m = MONTHS.indexOf(when.slice(0, 3).toLowerCase());
  const season = /spring/i.test(when) ? 3 : /summer/i.test(when) ? 6 : /fall|autumn/i.test(when) ? 9 : 0;
  return y * 12 + (m >= 0 ? m : season);
};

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
    return `
      <li class="stamp stamp-${k.id}" style="--x:${x}px;--y:${y}px;--tilt:${r}deg;justify-self:${just[i % just.length]}">
        <span class="stamp-cat">${esc(k.label)}</span>
        <span class="stamp-org">${esc(shortOrg(e.org))}</span>
        <span class="stamp-meta">${esc([e.where, e.when, /incoming/i.test(e.title) ? 'Incoming' : ''].filter(Boolean).join(' · '))}</span>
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

function noteEntry(e: Entry): string {
  return `
    <article class="nb-entry">
      <h3>${esc(e.title)}${e.when ? ` <span class="nb-when">${esc(e.when)}</span>` : ''}</h3>
      ${e.org ? `<p class="nb-org">${esc(e.org)}</p>` : ''}
      ${e.summary ? `<p>${esc(e.summary)}</p>` : ''}
      ${e.points?.length ? `<ul>${e.points.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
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

function safetyCard(p: Profile): string {
  const groups = p.skills.filter((s) => s.group !== 'Languages');
  return `
  <div class="sc">
    <header class="sc-head">
      <h2 id="card-title">${esc(C.safety_card.title)}</h2>
      <p>${esc(C.safety_card.subtitle)}</p>
    </header>
    <ol class="sc-grid">
      ${groups.map((g) => `
        <li class="sc-panel">
          <h3>${esc(g.group)}</h3>
          <ul>${g.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        </li>`).join('')}
    </ol>
  </div>`;
}

const RENDER: Record<CardId, (p: Profile) => string> = { passport, ticket, notebook, safetyCard };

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
