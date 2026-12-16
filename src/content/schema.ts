/**
 * Shape of the portfolio content and a validator for it.
 *
 * The words themselves live in content/profile.yaml (edit that file, not this
 * one). This module has no data in it, so the build config can use it too.
 */

/** While true, editor-only notes (things to confirm before publishing) are shown. */
export const DRAFT = false;

export interface Entry {
  title: string;
  org?: string;
  when?: string;
  where?: string;
  summary?: string;
  points?: string[];
  tags?: string[];
  links?: { label: string; href: string }[];
  /** Waiting on details from the résumé. */
  pending?: boolean;
  /** Editor note, shown only while DRAFT. */
  note?: string;
}

export interface Profile {
  name: string;
  headline: string;
  /** an optional second line under the headline */
  subheadline?: string;
  about: string[];
  interests: string[];
  experience: Entry[];
  research: Entry[];
  projects: Entry[];
  leadership: Entry[];
  volunteering: Entry[];
  skills: { group: string; items: string[] }[];
  education: Entry[];
  resume: { url: string | null; updated?: string };
  contact: { label: string; value: string; href: string }[];
  /** Life outside engineering (the "Off duty" section and the things on seat 10B). */
  offDuty: OffDuty;
  /** Editor notes for whole sections. */
  sectionNotes: Partial<Record<SectionId, string>>;
}

export interface ArtPiece { file: string; title: string; medium?: string; year?: string }
export interface OffDuty {
  /** bullets for the portfolio's Fun facts section */
  funFacts: string[];
  art: { summary?: string; media: string[]; pieces: ArtPiece[] };
  philippines: { title: string; place?: string; points: string[] };
  food: { summary?: string; menu: { course: string; dish: string }[] };
  active: { summary?: string; items: string[] };
}

export type SectionId = 'about' | 'experience' | 'research' | 'projects' | 'leadership' | 'volunteering' | 'skills' | 'education' | 'resume' | 'contact' | 'funfacts';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'experience', label: 'Experience' },
  { id: 'research', label: 'Research' },
  { id: 'projects', label: 'Projects' },
  { id: 'leadership', label: 'Leadership' },
  { id: 'volunteering', label: 'Volunteering' },
  { id: 'skills', label: 'Skills' },
  { id: 'education', label: 'Education' },
  { id: 'resume', label: 'Resume' },
  { id: 'contact', label: 'Contact' },
  { id: 'funfacts', label: 'Fun facts' },
];


type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Check content loaded from profile.yaml and return it typed. Problems are
 * reported together with where they are (e.g. "experience → item 3 → title"),
 * so a typo fails the build with a clear message instead of a broken page.
 */
export function parseProfile(raw: unknown): Profile {
  const errors: string[] = [];
  const at = (path: string, msg: string) => errors.push(`${path}: ${msg}`);
  const str = (v: unknown, path: string, required = true): string | undefined => {
    if (v === undefined || v === null || v === '') { if (required) at(path, 'is missing'); return undefined; }
    if (typeof v === 'number') return String(v);
    if (typeof v !== 'string') { at(path, `should be text, got ${Array.isArray(v) ? 'a list' : typeof v}`); return undefined; }
    return v.trim();
  };
  const strList = (v: unknown, path: string, required = false): string[] | undefined => {
    if (v === undefined || v === null) { if (required) at(path, 'is missing'); return required ? [] : undefined; }
    if (!Array.isArray(v)) { at(path, 'should be a list (lines starting with "- ")'); return []; }
    return v.map((x, i) => str(x, `${path} → item ${i + 1}`) ?? '');
  };
  const entry = (v: unknown, path: string): Entry => {
    if (!isObj(v)) { at(path, 'should be an entry with fields like title, org, when'); return { title: '' }; }
    const known = ['title', 'org', 'when', 'where', 'summary', 'points', 'tags', 'links', 'pending', 'note'];
    for (const k of Object.keys(v)) if (!known.includes(k)) at(`${path} → ${k}`, `unknown field (expected one of: ${known.join(', ')})`);
    const links = v.links === undefined ? undefined : Array.isArray(v.links)
      ? v.links.map((l, i) => isObj(l) ? { label: str(l.label, `${path} → links → item ${i + 1} → label`) ?? '', href: str(l.href, `${path} → links → item ${i + 1} → href`) ?? '' } : (at(`${path} → links → item ${i + 1}`, 'needs label and href'), { label: '', href: '' }))
      : (at(`${path} → links`, 'should be a list'), undefined);
    return {
      title: str(v.title, `${path} → title`) ?? '',
      org: str(v.org, `${path} → org`, false), when: str(v.when, `${path} → when`, false), where: str(v.where, `${path} → where`, false),
      summary: str(v.summary, `${path} → summary`, false),
      points: strList(v.points, `${path} → points`), tags: strList(v.tags, `${path} → tags`), links,
      pending: v.pending === true ? true : undefined, note: str(v.note, `${path} → note`, false),
    };
  };
  const entries = (v: unknown, path: string): Entry[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { at(path, 'should be a list of entries'); return []; }
    return v.map((e, i) => entry(e, `${path} → item ${i + 1}`));
  };

  if (!isObj(raw)) throw new Error('profile.yaml: the file is empty or not valid YAML');
  // section names as written at the left edge of the file; a few spelled-out forms are accepted too
  const ALIASES: Record<string, string> = {
    'leadership experience': 'leadership', 'leadership': 'leadership',
    'volunteering and outreach': 'volunteering', 'volunteering': 'volunteering', 'volunteer experience': 'volunteering', 'outreach': 'volunteering',
  };
  const TOP = ['name', 'headline', 'subheadline', 'about', 'interests', 'experience', 'research', 'projects', 'leadership', 'volunteering',
    'skills', 'education', 'resume', 'contact', 'off_duty'];
  const r: Raw = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = ALIASES[k.trim().toLowerCase()] ?? k;
    // a section name the site doesn't know would otherwise be dropped without a word
    if (!TOP.includes(key)) at(k, `not a section the site knows (expected one of: ${TOP.join(', ')})`);
    else r[key] = v;
  }
  const resume = isObj(r.resume) ? r.resume : {};
  const group = (v: unknown, path: string, keys: string[]): Raw => {
    if (v === undefined || v === null) { at(path, 'is missing'); return {}; }
    if (!isObj(v)) { at(path, 'should be a group of named lines'); return {}; }
    for (const k of Object.keys(v)) if (!keys.includes(k)) at(`${path} → ${k}`, `unknown field (expected one of: ${keys.join(', ')})`);
    return v;
  };
  const od = group(r.off_duty, 'off_duty', ['fun_facts', 'art', 'philippines', 'food', 'active']);
  const art = group(od.art, 'off_duty → art', ['summary', 'media', 'pieces']);
  const ph = group(od.philippines, 'off_duty → philippines', ['title', 'place', 'points']);
  const food = group(od.food, 'off_duty → food', ['summary', 'menu']);
  const act = group(od.active, 'off_duty → active', ['summary', 'items']);
  const list = <T,>(v: unknown, path: string, item: (x: Raw, p: string) => T): T[] => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) { at(path, 'should be a list (lines starting with "- ")'); return []; }
    return v.map((x, i) => isObj(x) ? item(x, `${path} → item ${i + 1}`) : (at(`${path} → item ${i + 1}`, 'should be a group of named lines'), item({}, `${path} → item ${i + 1}`)));
  };
  const offDuty: OffDuty = {
    funFacts: strList(od.fun_facts, 'off_duty → fun_facts', true) ?? [],
    art: {
      summary: str(art.summary, 'off_duty → art → summary', false),
      media: strList(art.media, 'off_duty → art → media') ?? [],
      pieces: list(art.pieces, 'off_duty → art → pieces', (x, p) => ({
        file: (str(x.file, `${p} → file`) ?? '').replace(/^\/+/, ''), title: str(x.title, `${p} → title`) ?? '',
        medium: str(x.medium, `${p} → medium`, false), year: str(x.year, `${p} → year`, false),
      })),
    },
    philippines: { title: str(ph.title, 'off_duty → philippines → title') ?? '', place: str(ph.place, 'off_duty → philippines → place', false), points: strList(ph.points, 'off_duty → philippines → points', true) ?? [] },
    food: {
      summary: str(food.summary, 'off_duty → food → summary', false),
      menu: list(food.menu, 'off_duty → food → menu', (x, p) => ({ course: str(x.course, `${p} → course`) ?? '', dish: str(x.dish, `${p} → dish`) ?? '' })),
    },
    active: { summary: str(act.summary, 'off_duty → active → summary', false), items: strList(act.items, 'off_duty → active → items', true) ?? [] },
  };
  const p: Profile = {
    name: str(r.name, 'name') ?? '',
    headline: str(r.headline, 'headline') ?? '',
    subheadline: str(r.subheadline, 'subheadline', false),
    about: strList(r.about, 'about', true) ?? [],
    interests: strList(r.interests, 'interests') ?? [],
    experience: entries(r.experience, 'experience'),
    research: entries(r.research, 'research'),
    projects: entries(r.projects, 'projects'),
    leadership: entries(r.leadership, 'leadership'),
    volunteering: entries(r.volunteering, 'volunteering'),
    skills: Array.isArray(r.skills) ? r.skills.map((g, i) => isObj(g)
      ? { group: str(g.group, `skills → item ${i + 1} → group`) ?? '', items: strList(g.items, `skills → item ${i + 1} → items`, true) ?? [] }
      : (at(`skills → item ${i + 1}`, 'needs group and items'), { group: '', items: [] })) : (r.skills === undefined ? [] : (at('skills', 'should be a list'), [])),
    education: entries(r.education, 'education'),
    resume: { url: str(resume.url, 'resume → url', false) ?? null, updated: str(resume.updated, 'resume → updated', false) },
    contact: Array.isArray(r.contact) ? r.contact.map((c, i) => isObj(c)
      ? { label: str(c.label, `contact → item ${i + 1} → label`) ?? '', value: str(c.value, `contact → item ${i + 1} → value`) ?? '', href: str(c.href, `contact → item ${i + 1} → href`) ?? '' }
      : (at(`contact → item ${i + 1}`, 'needs label, value and href'), { label: '', value: '', href: '' })) : (r.contact === undefined ? [] : (at('contact', 'should be a list'), [])),
    offDuty,
    sectionNotes: {},
  };
  if (errors.length) throw new Error(`profile.yaml has ${errors.length} problem${errors.length > 1 ? 's' : ''}:\n  - ${errors.join('\n  - ')}`);
  return p;
}
