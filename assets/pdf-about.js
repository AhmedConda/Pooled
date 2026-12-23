// What a paper says about itself, to start its study details from: a name such as "Smith 2020", where it was registered,
// and how it was designed. The country is left to the person: the first page often names the publisher's as well.
import { readSentences } from './pdf-prose.js';

const tidy = s => String(s ?? '').replace(/\s+/g, ' ').trim(), NOT = /^(?:practice|journal|clinical|citation|this|the|article|trial|research|medicine|open)\b/i;
const REGISTRY = /\b(?:NCT\s?\d{8}|ISRCTN\s?\d{8}|ChiCTR[\w-]{6,20}|ACTRN\s?\d{14}|(?:EUDRACT|EudraCT)\s?(?:number\s?)?\d{4}-\d{6}-\d{2}|CTRI\/\d{4}\/\d{2,3}\/\d{4,6}|IRCT[\dN]{10,20}|(?:UMIN|jRCTs?|JPRN-?\w*?)\d{6,12}|DRKS\d{8}|NTR\s?\d{3,5}|PACTR\d{12,16}|TCTR\d{11}|KCT\d{7}|RBR-\w{5,8})\b/i;
function design(text) {
  const x = text.toLowerCase(), random = /\brandomi[sz]ed\b|\brandomly (?:assigned|allocated)|\brandomi[sz]ation\b/.test(x); if (/\b(?:systematic review|meta-analysis)\b/.test(x.slice(0, 400))) return '';
  const kind = /\bcross-?over\b/.test(x) ? 'crossover' : /\bcluster[\s-]randomi[sz]ed\b/.test(x) ? 'cluster' : ''; if (random) return kind === 'crossover' ? 'Randomized crossover trial' : kind === 'cluster' ? 'Cluster randomized trial' : 'Randomized trial';
  return /\bcase[\s-]control\b/.test(x) ? 'Case-control study' : /\bcross-sectional\b/.test(x) ? 'Cross-sectional study' : /\bcohort\b/.test(x) ? 'Cohort study' : '';
}
// "Smith JA", "John A. Smith", "Smith, John": the family name.
function family(s) {
  const x = tidy(s).replace(/\b(?:MD|PhD|MSc|BSc|MBBS|RN|Dr|Prof|Professor)\b\.?/g, '').replace(/[\d*†‡§¶]+/g, '').trim().split(/\s*(?:;| and |&)\s*/)[0]; const parts = x.split(',')[0].trim().split(/\s+/).filter(Boolean);
  if (!parts.length || x.length > 80) return ''; const initials = /^\p{Lu}{1,3}\.?$/u; if (parts.length > 1 && initials.test(parts.at(-1))) return parts.filter(p => !initials.test(p)).join(' '); return /^\p{Lu}/u.test(parts.at(-1)) && /\p{Ll}/u.test(parts.at(-1)) ? `${/^(?:di|de|del|van|von|der|den|la|le|al|el|bin|ten)$/i.test(parts.at(-2) || '') && parts.length > 2 ? `${parts.at(-2)} ` : ''}${parts.at(-1)}` : '';
}
export function aboutPaper(pages, { name = '', info = {} } = {}) {
  const lines = pages.slice(0, 2).flatMap(p => p.runs), first = pages[0]?.runs || [], front = tidy(lines.map(r => r.str).join(' ')), all = tidy(pages.flatMap(p => p.runs).map(r => r.str).join(' ')), out = {};
  const lead = readSentences(pages.slice(0, 2)).slice(0, 14).map(s => s.text).join(' ');
  // The file's name often is the study's name already.
  const file = /^\W*(\p{Lu}[\p{L}'’-]+)(?:[\s_-]+(?:et[\s_-]*al\.?|and|&)?[\s_,.-]*(?:\p{Lu}[\p{L}'’-]+[\s_,.-]+)?)\(?((?:19|20)\d\d)[a-z]?\)?/u.exec(name);
  const cite = /\b(?:how to cite(?: this article)?|cite this article(?: as)?|to cite this article|citation|cite as)\s*:?\s*(\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?)(?:,| \p{Lu}{1,3}\b)/iu.exec(front);
  const big = Math.max(0, ...first.filter(r => r.y < (pages[0]?.height || 800) * .6 && r.str.trim().length > 8).map(r => r.h)), title = first.findLastIndex(r => r.h > .93 * big), after = first.slice(title + 1, title + 6).map(r => r.str).find(s => /^\s*\p{Lu}[\p{L}.'’-]+(?: [\p{L}.'’-]+){1,4}/u.test(s) && !/\b(?:journal|article|original|research|trial|abstract|open|access|university|department)\b/i.test(s));
  const who = file?.[1] || (cite && !NOT.test(cite[1]) ? cite[1].replace(/ \p{Lu}{1,3}$/u, '') : '') || family(info.Author) || (after ? family(after.split(/,|\d| and /)[0]) : '');
  // The newest year on the first page is when it was published. Older ones belong to its references.
  const now = new Date().getFullYear() + 1, years = (tidy(first.map(r => r.str).join(' ')).match(/\b(?:19[89]|20[0-4])\d\b/g) || []).filter(y => +y <= now), year = file?.[2] || years.sort().at(-1) || '', bare = tidy(name);
  out.study = who ? tidy(`${who} ${year}`) : bare;
  const reg = REGISTRY.exec(all)?.[0];
  out.info = { Design: design(`${info.Title || ''} ${lead}`), Registration: reg ? reg.replace(/\s/g, '') : '' }; return out;
}
