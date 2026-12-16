/**
 * The site's interface text (content/site.yaml): every label, hint and heading that is not
 * part of the profile. parseSite() checks the file against the expected shape so that a
 * missing or misspelt key fails the build with a readable message instead of a blank label.
 */
type S = string;
export interface Site {
  page: { title: S; description: S };
  loading: S; reconnecting: S;
  cabin: {
    brand: S; portfolio_link: S; resume_link: S; hint: S; hint_touch: S; tips: S[]; reset_view: S;
    seatbelt_message: S; outside_message: S; laptop_hint: S; laptop_app: S; laptop_offline: S; laptop_open: S;
    hover: {
      laptop: S; laptop_stowed: S; ife: S; window: S; window_back: S; dimmer_up: S; dimmer_down: S;
      reading_light: S; earbuds: S; tray_out: S; tray_in: S; passport: S; ticket: S; notebook: S; safety_card: S;
      sketchbook: S; guidebook: S; meal: S; boba: S; carry_on: S;
    };
    help_title: S; help: { what: S; how: S; touch: S }[]; help_close: S;
    discoveries: {
      title: S; button: S; intro: S; found: S; all_found: S; not_yet: S; reset: S; close: S;
      items: Record<import('../ui/discoveries').DiscoveryId, { done: S; hint: S }>;
    };
  };
  portfolio: {
    back_to_cabin: S; enter_cabin: S; skip_link: S; explore_cabin: S; explore_hint: S; explore_hint_touch: S;
    sections: Record<'about' | 'experience' | 'research' | 'projects' | 'skills' | 'education' | 'resume' | 'contact' | 'funfacts', S>;
    intros: Record<'about' | 'experience' | 'research' | 'projects' | 'skills' | 'education' | 'resume' | 'contact' | 'funfacts', S>;
    passenger: S;
    route: Record<'from' | 'via' | 'to', { label: S; code: S; city: S }>;
    seat_label: S; seat: S; gate_label: S; map_title: S;
    status: { arrived: S; now: S; scheduled: S };
    interests: S; fun_facts_art: S; details_coming: S; resume_download: S; resume_updated: S; resume_pending: S; footer: S; footer_2: S; notes_link: S;
  };
  notes: { title: S; updated: S; sections: { heading: S; body: S[] }[] };
  cards: {
    see_in_portfolio: S; close: S;
    passport: { kicker: S; surname: S; given_names: S; field: S; institution: S; languages: S; entries: S; stamp_internship: S; stamp_research: S; stamp_retail: S; link: S };
    boarding_pass: { title: S; passenger: S; seat: S; departed: S; arrives: S; connecting: S; link: S };
    notebook: { projects: S; research: S; link: S };
    safety_card: { title: S; subtitle: S; footer: S; link: S };
    sketchbook: { title: S; empty: S; link: S };
    guidebook: { kicker: S; link: S };
    menu: { title: S; kicker: S; link: S };
    carry_on: { title: S; tag: S; name_label: S; list_label: S; link: S };
  };
}

// expected shape: 's' text, 'S' text that may be empty, ['s'] list of text, [{...}] list of objects
type Shape = 's' | 'S' | Shape[] | { [k: string]: Shape };
const sec = (v: 's' | 'S') => ({ about: v, experience: v, research: v, projects: v, skills: v, education: v, resume: v, contact: v, funfacts: v });
const stop = { label: 's', code: 's', city: 's' } as const;
const item = { done: 's', hint: 's' } as const;
const SHAPE: Shape = {
  page: { title: 's', description: 's' },
  loading: 's', reconnecting: 's',
  cabin: {
    brand: 's', portfolio_link: 's', resume_link: 's', hint: 's', hint_touch: 's', tips: ['s'], reset_view: 's',
    seatbelt_message: 's', outside_message: 's', laptop_hint: 's', laptop_app: 's', laptop_offline: 's', laptop_open: 's',
    hover: {
      laptop: 's', laptop_stowed: 's', ife: 's', window: 's', window_back: 's', dimmer_up: 's', dimmer_down: 's',
      reading_light: 's', earbuds: 's', tray_out: 's', tray_in: 's', passport: 's', ticket: 's', notebook: 's', safety_card: 's',
      sketchbook: 's', guidebook: 's', meal: 's', boba: 's', carry_on: 's',
    },
    help_title: 's', help: [{ what: 's', how: 's', touch: 's' }], help_close: 's',
    discoveries: {
      title: 's', button: 's', intro: 's', found: 's', all_found: 's', not_yet: 's', reset: 's', close: 's',
      items: { laptop: item, ife: item, window: item, shade: item, sky: item, reading_light: item, sound: item, tray: item, passport: item, ticket: item, notebook: item, safety_card: item, sketchbook: item, guidebook: item, meal: item, boba: item, carry_on: item, aisle: item, walk: item },
    },
  },
  portfolio: {
    back_to_cabin: 's', enter_cabin: 's', skip_link: 's', explore_cabin: 's', explore_hint: 'S', explore_hint_touch: 'S', sections: sec('s'), intros: sec('S'), passenger: 's',
    route: { from: stop, via: stop, to: stop },
    seat_label: 's', seat: 's', gate_label: 's', map_title: 's', status: { arrived: 's', now: 's', scheduled: 's' },
    interests: 's', fun_facts_art: 's', details_coming: 's', resume_download: 's', resume_updated: 's', resume_pending: 's', footer: 'S', footer_2: 'S', notes_link: 's',
  },
  notes: { title: 's', updated: 'S', sections: [{ heading: 's', body: ['s'] }] },
  cards: {
    see_in_portfolio: 's', close: 's',
    passport: { kicker: 's', surname: 's', given_names: 's', field: 's', institution: 's', languages: 's', entries: 's', stamp_internship: 's', stamp_research: 's', stamp_retail: 's', link: 's' },
    boarding_pass: { title: 's', passenger: 's', seat: 's', departed: 's', arrives: 's', connecting: 's', link: 's' },
    notebook: { projects: 's', research: 's', link: 's' },
    safety_card: { title: 's', subtitle: 's', footer: 's', link: 's' },
    sketchbook: { title: 's', empty: 's', link: 's' },
    guidebook: { kicker: 's', link: 's' },
    menu: { title: 's', kicker: 's', link: 's' },
    carry_on: { title: 's', tag: 's', name_label: 's', list_label: 's', link: 's' },
  },
};

function check(v: unknown, shape: Shape, path: string, errs: string[]): unknown {
  const at = path || 'the file';
  if (shape === 's' || shape === 'S') {
    if (typeof v === 'number' || typeof v === 'boolean') v = String(v);
    if (v == null && shape === 'S') return '';
    if (typeof v !== 'string') { errs.push(`${at}: should be text`); return ''; }
    if (shape === 's' && !v.trim()) errs.push(`${at}: is empty`);
    return v;
  }
  if (Array.isArray(shape)) {
    if (!Array.isArray(v)) { errs.push(`${at}: should be a list (lines starting with "- ")`); return []; }
    return v.map((x, i) => check(x, shape[0], `${path} → item ${i + 1}`, errs));
  }
  if (v == null || typeof v !== 'object' || Array.isArray(v)) { errs.push(`${at}: should be a group of named lines`); return {}; }
  const o = v as Record<string, unknown>, out: Record<string, unknown> = {};
  for (const k of Object.keys(o)) if (!(k in shape)) errs.push(`${path ? path + ' → ' : ''}${k}: is not a known name (typo?)`);
  for (const [k, sub] of Object.entries(shape)) {
    const p = path ? `${path} → ${k}` : k;
    if (!(k in o)) { errs.push(`${p}: is missing`); continue; }
    out[k] = check(o[k], sub, p, errs);
  }
  return out;
}

export function parseSite(raw: unknown): Site {
  const errs: string[] = [];
  const site = check(raw, SHAPE, '', errs) as Site;
  if (errs.length) throw new Error(`content/site.yaml has ${errs.length} problem(s):\n  - ${errs.join('\n  - ')}`);
  return site;
}

/** "{tap}" → Click / Tap */
export const tapWord = (s: string, touch: boolean) => s.replace(/\{tap\}/g, touch ? 'Tap' : 'Click');
