/**
 * Discoveries: a running tally of the things there are to find and do in the cabin. Each one is
 * ticked off the first time it happens; the list (the "star" button) shows what has been found
 * and a nudge for what hasn't. Progress is kept in this browser only (localStorage).
 */
import { site, } from '../content/site';
import { tapWord } from '../content/siteSchema';

export const DISCOVERY_IDS = [
  'laptop', 'ife', 'window', 'shade', 'sky', 'reading_light', 'sound', 'tray',
  'passport', 'ticket', 'notebook', 'safety_card', 'sketchbook', 'guidebook', 'meal', 'boba', 'carry_on',
  'aisle', 'walk',
] as const;
export type DiscoveryId = typeof DISCOVERY_IDS[number];

const KEY = 'mf-discoveries';
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export class Discoveries {
  private found = new Set<DiscoveryId>();
  readonly sheet: HTMLElement;
  private btn: HTMLButtonElement;
  private badge: HTMLElement;
  private list: HTMLElement;
  private count: HTMLElement;

  constructor(btn: HTMLButtonElement, private onFound: (text: string) => void, private touch: boolean) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
      if (Array.isArray(saved)) for (const id of saved) if ((DISCOVERY_IDS as readonly string[]).includes(id)) this.found.add(id);
    } catch { /* storage off: progress lasts for this visit */ }
    const T = site.cabin.discoveries;
    this.btn = btn;
    this.badge = document.createElement('span');
    this.badge.className = 'found-badge';
    this.badge.setAttribute('aria-hidden', 'true');
    btn.append(this.badge);
    this.sheet = document.createElement('aside');
    this.sheet.id = 'found';
    this.sheet.className = 'sheet found-sheet';
    this.sheet.hidden = true;
    this.sheet.setAttribute('aria-labelledby', 'found-title');
    this.sheet.innerHTML = `<h2 id="found-title">${esc(T.title)} <span class="found-count"></span></h2>
      <p class="found-intro">${esc(T.intro)}</p>
      <ul class="found-list"></ul>
      <div class="found-actions"><button class="link" type="button" data-act="close">${esc(T.close)}</button>
      <button class="link found-reset" type="button" data-act="reset">${esc(T.reset)}</button></div>`;
    document.body.append(this.sheet);
    this.list = this.sheet.querySelector('.found-list')!;
    this.count = this.sheet.querySelector('.found-count')!;
    this.sheet.querySelector('[data-act="close"]')!.addEventListener('click', () => { this.toggle(false); this.btn.focus(); });
    this.sheet.querySelector('[data-act="reset"]')!.addEventListener('click', () => {
      this.found.clear(); this.save(); this.render();
    });
    btn.addEventListener('click', () => this.toggle());
    this.render();
  }

  get total() { return DISCOVERY_IDS.length; }
  get size() { return this.found.size; }
  has(id: DiscoveryId) { return this.found.has(id); }

  mark(id: DiscoveryId) {
    if (this.found.has(id)) return;
    this.found.add(id);
    this.save();
    this.render();
    const T = site.cabin.discoveries;
    const text = this.found.size === this.total ? T.all_found : `${T.found} · ${T.items[id].done} (${this.found.size}/${this.total})`;
    this.onFound(text);
    this.btn.classList.remove('pop'); void this.btn.offsetWidth; this.btn.classList.add('pop');
  }

  toggle(show?: boolean) {
    const s = show ?? this.sheet.hidden;
    this.sheet.hidden = !s;
    this.btn.setAttribute('aria-expanded', String(s));
    if (s) (this.sheet.querySelector('[data-act="close"]') as HTMLElement).focus({ preventScroll: true });
  }

  private save() {
    try { localStorage.setItem(KEY, JSON.stringify([...this.found])); } catch { /* ignore */ }
  }

  private render() {
    const T = site.cabin.discoveries, n = this.found.size;
    this.badge.textContent = String(n);
    this.btn.classList.toggle('complete', n === this.total);
    const label = `${T.button}: ${n} of ${this.total} found`;
    this.btn.setAttribute('aria-label', label); this.btn.title = label;
    this.count.textContent = `${n}/${this.total}`;
    this.sheet.querySelector<HTMLElement>('.found-reset')!.hidden = n === 0;
    this.list.innerHTML = DISCOVERY_IDS.map((id) => {
      const it = T.items[id], done = this.found.has(id);
      return `<li class="${done ? 'done' : ''}"><span class="found-mark" aria-hidden="true">${done ? '✓' : '·'}</span>`
        + `<span>${done ? esc(it.done) : `<span class="visually-hidden">${esc(T.not_yet)}: </span>${esc(tapWord(it.hint, this.touch))}`}</span></li>`;
    }).join('');
  }
}
