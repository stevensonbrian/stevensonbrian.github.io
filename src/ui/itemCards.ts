import type { Profile, Entry } from '../content/profile';

/**
 * Cards for the things in the seat pocket. Every line of text comes from the
 * profile (content/profile.ts); the cards only frame it as travel documents.
 */
export type CardId = 'passport' | 'ticket' | 'notebook' | 'safetyCard';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const shortOrg = (org = '') => org.split(',')[0].trim();
const sectionFor: Record<CardId, { hash: string; label: string }> = {
  passport: { hash: '#pf-contact', label: 'Contact' },
  ticket: { hash: '#pf-education', label: 'Education' },
  notebook: { hash: '#pf-projects', label: 'Projects' },
  safetyCard: { hash: '#pf-skills', label: 'Skills' },
};

function passport(p: Profile): string {
  const [given, ...rest] = p.name.split(' ');
  const surname = rest.join(' ');
  const edu = p.education[0];
  const lang = p.skills.find((s) => s.group === 'Languages');
  // machine-readable-zone styling only: name line, then filler (no document number or country code)
  const mrz = esc(`P<<${surname.toUpperCase()}<<${given.toUpperCase()}`.padEnd(44, '<')) + '<br>' + esc('<'.repeat(44));
  const stamps = [...p.research, ...p.experience].map((e, i) => `
    <li class="stamp s${i % 4}">
      <span class="stamp-org">${esc(shortOrg(e.org))}</span>
      <span class="stamp-meta">${esc([e.where, e.when, /incoming/i.test(e.title) ? 'Incoming' : ''].filter(Boolean).join(' · '))}</span>
    </li>`).join('');
  return `
  <div class="pp-spread">
    <section class="pp-page pp-data" aria-label="Data page">
      <p class="pp-kicker">Passport · Contact</p>
      <h2 id="card-title" class="pp-name"><span>${esc(surname.toUpperCase())}</span> ${esc(given)}</h2>
      <dl class="pp-fields">
        ${edu ? `<div><dt>Field</dt><dd>${esc(edu.title)}</dd></div>
        <div><dt>Institution</dt><dd>${esc([edu.org, edu.where].filter(Boolean).join(', '))}</dd></div>` : ''}
        ${p.contact.map((c) => `<div><dt>${esc(c.label)}</dt><dd><a href="${esc(c.href)}"${c.href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${esc(c.value)}</a></dd></div>`).join('')}
        ${lang ? `<div><dt>Languages</dt><dd>${lang.items.map(esc).join(' · ')}</dd></div>` : ''}
      </dl>
      <p class="pp-mrz" aria-hidden="true">${mrz}</p>
    </section>
    <section class="pp-page pp-visas" aria-label="Entries">
      <p class="pp-kicker">Entries</p>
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
      <header class="bp-head"><span>Boarding pass</span><span>${esc(edu?.org ?? '')}</span></header>
      <div class="bp-row bp-who">
        <div><span class="bp-l">Passenger</span><span class="bp-v">${esc(surname)} / ${esc(given)}</span></div>
        <div><span class="bp-l">Seat</span><span class="bp-v">10A</span></div>
      </div>
      <div class="bp-route">
        <div><span class="bp-l">Departed</span><span class="bp-big">${esc(from ?? '')}</span></div>
        <span class="bp-arrow" aria-hidden="true">&#9992;</span>
        <div><span class="bp-l">Arrives</span><span class="bp-big">${esc(to ?? '')}</span></div>
      </div>
      <h2 id="card-title" class="bp-title">${esc(edu?.title ?? 'Education')}</h2>
      <p class="bp-sub">${esc([edu?.org, edu?.where].filter(Boolean).join(' · '))}</p>
      <ul class="bp-notes">${pts.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>
    <aside class="bp-stub" aria-label="Connecting flight">
      <span class="bp-l">Connecting flight</span>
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
      <h2 id="card-title" class="nb-h">Projects</h2>
      ${p.projects.map(noteEntry).join('')}
    </section>
    <section class="nb-page">
      <h2 class="nb-h">Research</h2>
      ${p.research.map(noteEntry).join('')}
    </section>
  </div>`;
}

function safetyCard(p: Profile): string {
  const groups = p.skills.filter((s) => s.group !== 'Languages');
  return `
  <div class="sc">
    <header class="sc-head">
      <h2 id="card-title">Safety information</h2>
      <p>Skills on board. Please read before take-off.</p>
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
          <a class="link card-more" href="portfolio/">See it in the portfolio</a>
          <button class="link card-close" type="button" data-close>Close</button>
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
    this.more.textContent = `${s.label} in the portfolio`;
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
