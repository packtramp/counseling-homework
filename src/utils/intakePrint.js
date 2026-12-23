import { askedFields, resolve } from '../../api/_lib/intakeSchema.js';

/**
 * Turns submitted answers into the one-page print layout (approved sample: sandbox/print-view.html):
 * a facts bar, two info boxes, ONLY the ticked checklist words, then typed answers in two columns.
 * Anything answered but not placed by name below still prints, under its full question, so a new
 * question can never silently vanish from the page.
 */
const BAR = [['Age', 'age'], ['Sex', 'sex'], ['Address', 'address', 'state', 'zip'], ['Occupation', 'occupation'], ['Referred by', 'referredBy']];
const FAMILY = [
  ['Marital Status', 'marital'], ['Have you ever been', 'everBeen'], ['Ever engaged', 'everEngaged'],
  ['Engagements ended', 'engagedCount'], ['Divorces', 'divorcedCount'], ['Times widowed', 'widowedCount'],
  ['Times separated', 'sepTimes'], ['Times married', 'timesMarried', 'timesMarriedSep', 'timesMarriedDW'],
  ['Dating', 'partnerName'], ['They are willing to come / in favor', 'partnerWilling', 'partnerFavor'],
  ['Spouse', 'spouseName'], ['Years married', 'yearsMarried'], ['Living together', 'livingTogether'],
  ['Spouse willing to come / in favor', 'spouseWilling', 'spouseFavor'], ['If no or uncertain, explain', 'spouseWillingWhy'],
  ['Contact spouse?', 'mayContactSpouse', 'spouseCell', 'spouseEmail'], ['Spouse prev. married', 'spousePrevMarried'],
  ['Divorce ever filed', 'everDivorceFiled'], ['Children', 'children'],
];
const LIFE = [
  ['Health', 'physHealth', 'physHealthOther'], ['Restful sleep', 'sleep'], ['Medication', 'medication'],
  ['Drugs', 'drugs', 'drugsExplain'], ['Alcohol', 'alcohol'], ['Smoke', 'smoke'], ['Primary care physician', 'pcp'],
  ['Last exam · results', 'lastExam', 'examResults'], ['Seen psychiatrist/counselor', 'seenCounselor', 'dsm'],
  ['Arrested', 'arrested', 'arrestedExplain'], ['Denomination', 'denom'], ['Attends church', 'attendChurch', 'attendChurchWhich'],
  ['Member', 'isMember'], ['Church attendance per month', 'attendance'], ['Christian', 'christian'], ['Believes in God', 'believeGod'], ['Prays', 'pray'],
  ['Reads Bible', 'readBible'], ['Debt', 'debt', 'debtAmount'], ['Money a struggle?', 'moneyStruggle'],
  ['Hrs/day on games', 'hrsGames'], ['Hrs/day on internet', 'hrsInternet'], ['Hrs/day on social media', 'hrsSocial'],
];
// What brings them here prints first.
const FLOW_FIRST = 'What brings you here';

export function buildPrintModel({ kind, answers }) {
  const asked = askedFields(kind, answers).filter(({ field }) => answers[field.id] != null && answers[field.id] !== '');
  const has = new Set(asked.map(({ field }) => field.id));
  const used = new Set(['name', 'phone', 'email', 'checklist', 'checklistOther']);
  const val = (id) => (Array.isArray(answers[id]) ? answers[id].join(', ') : String(answers[id]));
  const rows = (defs) => defs.map(([label, ...ids]) => {
    const mine = ids.filter((id) => has.has(id));
    mine.forEach((id) => used.add(id));
    return mine.length ? [label, mine.map(val).join(ids[0] === 'address' ? ', ' : ' · ')] : null;
  }).filter(Boolean);

  const bar = rows(BAR);
  const family = rows(FAMILY);
  const life = rows(LIFE);
  const flow = [];
  for (const { field, section } of asked) {
    if (used.has(field.id)) continue;
    let g = flow.find((x) => x.tag === section.tag);
    if (!g) flow.push(g = { tag: section.tag, items: [] });
    g.items.push([field.id, resolve(field.label, answers), val(field.id)]);
  }
  flow.sort((a, b) => (b.tag === FLOW_FIRST) - (a.tag === FLOW_FIRST));
  const checked = (answers.checklist || []).map((c) => (c === 'Other' && answers.checklistOther ? `Other: ${answers.checklistOther}` : c));
  return { name: answers.name || '', bar, family, life, checked, flow };
}
