/**
 * The Personal Data Inventory (PDI): every question, its wording, and the branching.
 * Shared by the /intake wizard (browser) and the submit check (server), so the two can
 * never disagree about what was asked. Questions, wording and show-if rules are ported
 * straight from the approved design (sandbox/intake-wizard.html, Roby + Nate, 12/23/26).
 * Do not reword questions here without Roby.
 */

/* ---------- gates ---------- */
const married    = a => a.marital === 'Married';
const sep        = a => a.marital === 'Separated';
const hasSpouse  = a => married(a) || sep(a);        // still married legally → still has a spouse
const dating     = a => a.marital === 'Dating';
const single     = a => a.marital === 'Single';
const divWid     = a => a.marital === 'Divorced' || a.marital === 'Widowed';  // straight to when / what / times married (Roby 10/14)   // Single = NEVER married (Roby 10/14); married-then-not picks Divorced/Widowed
const everMar    = a => ['Married','Separated','Divorced','Widowed'].includes(a.marital);
const hasKids    = a => a.children === 'Yes';
const inc        = (a,k,v) => Array.isArray(a[k]) && a[k].includes(v);

const SCALE = ['Never','Once a month','Once a week','Multiple times a week','Daily'];
/* Fields NOT required (everything else shows a *). Flip any of these as we decide. */
export const OPTIONAL = new Set(['occupation','partnerName','anythingElse','spouseCell','spouseEmail',
 'spouseWillingWhy','chronic','sleep','pcp','lastExam','examResults','upsets','medicationWhat','drugsExplain',
 'dsm','arrestedExplain','physHealthOther','denom','attendance','religiousChanges','testimony',
 'hrsGames','hrsInternet','hrsSocial','checklistOther']);

export const CHECKLIST = ['Abuse','Anger','Anxiety','Apathy','Bitterness','Children','Communication','Conflict',
 'Contentment','Deception','Decision Making','Depression','Drunkenness','Eating/Food','Envy','Fear',
 'Finances','Gambling','Guilt','Health','Laziness','Loneliness','Marriage','Memory/Confusion','Moodiness',
 'Parenting','Perfectionism','Purity','Rebellion','Sadness','Self-Control','Self-Image','Self-Injury',
 'Sex','Sexual Sin','Suicide (thoughts of)','Time Wasting','Other'];

/* ---------- schema ---------- */
/* The 6 named steps people see (Roby 12/23). Several small pages can belong to one step. */
export const STEP_NAMES = ['About you','Relationships','What brings you here','Family & health','Spiritual life','Money & time'];
export const STEP_OF = {you:0, rel:1,spouse:1,spouse2:1, issue:2,issue2:2,checklist:2, family:3,health:3,health2:3,health3:3, church:4,faith:4, money:5};
export const SECTIONS = [
  {page:'you',tag:'Personal Identification', fields:[
    {id:'name',type:'text',label:'Name',help:(a,ctx)=>ctx?.prefilled?'Already filled in for you. Fix it if anything is off.':'',placeholder:'First and last name'},
    {id:'age',type:'number',label:'Age',short:true},
    {id:'sex',type:'radio',label:'Sex',options:['Male','Female']},
    {id:'referredBy',type:'text',label:'Referred here by'},
  ]},
  {page:'you',tag:'Personal Identification', fields:[
    {id:'address',type:'text',label:'Address'},
    {id:'state',half:true,type:'text',label:'State'},
    {id:'zip',half:true,type:'text',label:'Zip'},
    {id:'occupation',type:'text',label:'Occupation',help:'Optional.'},
  ]},
  {page:'you',tag:'Personal Identification', fields:[
    {id:'marital',type:'radio',label:'Marital Status',options:['Single','Dating','Married','Separated','Divorced','Widowed'],help:'This decides what we ask next.'},
  ]},
  // Roby 10/14: EVERY status answers "Have you ever been" first; each box checked gets how many / when / what happened.
  {page:'rel',tag:'Relationship history', fields:[
    // Married (Roby 10/14): Separated · Divorced · Widowed - no Engaged (they obviously were).
    {id:'everEngaged',type:'radio',label:'Have you ever been engaged?',options:['Yes','No'],help:'An engagement that ended without a wedding.',showIf:single},
    {id:'everBeen',type:'checkbox',label:'Have you ever been… (check all that apply)',showIf:a=>!single(a)&&!divWid(a),
     options:a=>married(a)?['Separated','Divorced','Widowed','None of these']:sep(a)?['Divorced','Widowed','None of these']:['Engaged','Divorced','Widowed','None of these'],
     help:a=>(married(a)||sep(a))?'':'"Engaged" here means an engagement that ended without a wedding.'},
  ]},
  {page:'rel',tag:'Relationship history', showIf:a=>inc(a,'everBeen','Separated'), fields:[
    {id:'everSepWhen',type:'text',label:'Separated — when?'},
    {id:'everSepWhat',type:'textarea',label:'What happened?'},
  ]},
  {page:'rel',tag:'Relationship history', showIf:a=>single(a)?a.everEngaged==='Yes':(!divWid(a)&&inc(a,'everBeen','Engaged')), fields:[
    {id:'engagedWhen',type:'text',label:'Engaged — when?'},
    {id:'engagedWhat',type:'textarea',label:'What happened?'},
    {id:'engagedCount',type:'number',label:'How many engagements ended without a wedding?',short:true},
  ]},
  {page:'rel',tag:'Relationship history', showIf:divWid, fields:[
    {id:'dwWhen',type:'text',label:a=>a.marital==='Widowed'?'When did your spouse pass away?':'When did your divorce happen?'},
    {id:'dwWhat',type:'textarea',label:'What happened?'},
    {id:'timesMarriedDW',type:'number',label:'How many times have you been married?',short:true},
  ]},
  {page:'rel',tag:'Relationship history', showIf:a=>!single(a)&&!divWid(a)&&inc(a,'everBeen','Divorced'), fields:[
    {id:'divorcedWhen',type:'text',label:'Divorced — when?'},
    {id:'divorcedWhat',type:'textarea',label:'What happened?'},
    {id:'divorcedCount',type:'number',label:'How many divorces?',short:true,showIf:a=>!married(a)&&!sep(a)},
  ]},
  {page:'rel',tag:'Relationship history', showIf:a=>!single(a)&&!divWid(a)&&inc(a,'everBeen','Widowed'), fields:[
    {id:'widowedWhen',type:'text',label:'Widowed — when?'},
    {id:'widowedWhat',type:'textarea',label:'What happened?'},
    {id:'widowedCount',type:'number',label:'How many times have you lost a spouse?',short:true,showIf:a=>!married(a)&&!sep(a)},
  ]},
  // Separated (Roby 10/14): ALWAYS asked, whatever they checked - this separation + times married.
  {page:'rel',tag:'Separation', showIf:sep, fields:[
    {id:'sepTimes',type:'number',label:'How many times have you been separated?',short:true},
    {id:'sepWhen',type:'text',label:'When did this separation happen?'},
    {id:'sepWhat',type:'textarea',label:'What happened?'},
    {id:'timesMarriedSep',type:'number',label:'How many times have you been married (counting this marriage)?',short:true},
  ]},
  {page:'rel',tag:'Relationship history', showIf:a=>married(a)&&(inc(a,'everBeen','Divorced')||inc(a,'everBeen','Widowed')), fields:[
    {id:'timesMarried',type:'number',label:'How many times have you been married (counting this marriage)?',short:true},
  ]},
  {page:'rel',tag:'Relationship', showIf:dating, fields:[
    {id:'partnerName',type:'text',label:"The person you're dating — their name"},
    {id:'partnerWilling',type:'radio',label:'Is the person you’re dating willing to come for counseling?',options:['Yes','No','Uncertain']},
    {id:'partnerFavor',type:'radio',label:'Are they in favor of your coming?',options:['Yes','No','Uncertain']},
  ]},
  {page:'spouse',tag:'Marriage & Family Information', showIf:hasSpouse, fields:[
    {id:'spouseName',type:'text',label:'Spouse'},
    {id:'spouseWilling',type:'radio',label:'Is your spouse willing to come for counseling?',options:['Yes','No','Uncertain','Not applicable']},
    {id:'spouseWillingWhy',type:'text',label:'If no or uncertain, explain',showIf:a=>['No','Uncertain'].includes(a.spouseWilling)},
    {id:'spouseFavor',type:'radio',label:'Is your spouse in favor of your coming?',options:['Yes','No','Uncertain']},
  ]},
  {page:'spouse',tag:'Marriage & Family Information', showIf:hasSpouse, fields:[
    {id:'yearsMarried',type:'number',label:'How many years have you been married?',short:true},
    {id:'howMet',type:'textarea',label:'Briefly describe how you two met and your dating experience',help:'Where you met — a club, church, school — helps us understand the story.'},
  ]},
  {page:'spouse2',tag:'Separation', showIf:sep, fields:[
    {id:'livingTogether',type:'radio',label:'Are you currently living together?',options:['Yes','No']},
  ]},
  {page:'spouse2',tag:'Marriage & Family Information', showIf:hasSpouse, fields:[
    {id:'spouseCell',half:true,type:'tel',label:"Spouse's cell phone"},
    {id:'spouseEmail',half:true,type:'email',label:"Spouse's email"},
    {id:'mayContactSpouse',type:'radio',label:'May we contact your spouse for more context?',options:['Yes','No']},
  ]},
  // Roby 10/14: NO generic "married before?" gate after status - married/separated/divorced/widowed
  // obviously have been. Status goes straight to its own questions; the OG PDI marriage-history
  // questions only make sense with a CURRENT spouse.
  {page:'spouse2',tag:'Marriage history', showIf:hasSpouse, fields:[
    {id:'spousePrevMarried',type:'radio',label:'Has your spouse been previously married?',options:['Yes','No']},
    {id:'everSeparated',type:'radio',label:'Have the two of you ever been separated?',options:['Yes','No'],showIf:a=>!sep(a)&&!married(a)},
    {id:'everDivorceFiled',type:'radio',label:'Have you or your spouse ever filed for divorce?',options:['Yes','No']},
  ]},

  {page:'issue',tag:'What brings you here', fields:[
    {id:'problem',type:'textarea',tall:true,label:'What is your problem? (What brings you here?)'},
  ]},
  {page:'issue2',tag:'What brings you here', fields:[
    {id:'doneAbout',type:'textarea',label:'What have you done about the problem?'},
  ]},
  {page:'issue2',tag:'What brings you here', fields:[
    {id:'wantUsToDo',type:'textarea',label:'What do you want us to do?'},
    {id:'anythingElse',type:'textarea',label:'Is there any other information we should know?',help:'Optional.'},
  ]},
  {page:'checklist',tag:'What brings you here', fields:[
    {id:'checklist',type:'checkbox',label:'Problem Checklist — select all that apply',options:CHECKLIST,grid:true},
    {id:'checklistOther',type:'text',label:'If "Other," explain',showIf:a=>inc(a,'checklist','Other')},
  ]},

  {page:'family',tag:'Family', fields:[
    {id:'children',type:'radio',label:'Do you have any children?',options:['Yes','No']},
    {id:'childrenList',type:'textarea',label:'Please list names, ages, and genders',help:'Note if any are married, deceased, or from another relationship.',showIf:hasKids},
    {id:'relChildren',type:'textarea',label:'Describe your relationship with your children',showIf:hasKids},
  ]},
  {page:'family',tag:'Family', fields:[
    {id:'relParents',type:'textarea',label:'Describe your relationship with your parents'},
    {id:'relInLaws',type:'textarea',label:'Describe your relationship with your in-laws',showIf:everMar},
  ]},

  {page:'health',tag:'Health Information', fields:[
    {id:'physHealth',type:'radio',label:'How would you rate your physical health?',options:['Very Good','Average','Declining','Other']},
    {id:'physHealthOther',type:'text',label:'If "Other," explain',showIf:a=>a.physHealth==='Other'},
    {id:'chronic',type:'textarea',label:'Please list any chronic conditions, important illnesses, injuries or handicaps'},
    {id:'sleep',type:'text',label:'How much restful sleep do you generally get at night?'},
  ]},
  {page:'health',tag:'Health Information', fields:[
    {id:'pcp',type:'text',label:"Primary care physician's name and address"},
    {id:'lastExam',half:true,type:'text',label:'Date of last medical examination'},
    {id:'examResults',half:true,type:'text',label:'Results'},
  ]},
  {page:'health2',tag:'Health Information', fields:[
    {id:'medication',type:'radio',label:'Are you presently taking medication?',options:['Yes','No']},
    {id:'medicationWhat',type:'textarea',label:'Which medication(s), and the reason?',showIf:a=>a.medication==='Yes'},
    {id:'drugs',type:'radio',label:'Have you ever used drugs for anything other than medical purposes?',options:['Yes','No']},
    {id:'drugsExplain',type:'text',label:'Please explain',showIf:a=>a.drugs==='Yes'},
    {id:'alcohol',type:'text',label:'Do you drink alcoholic beverages? How often and how much?'},
    {id:'smoke',type:'text',label:'Do you smoke? How often and how much?'},
  ]},
  {page:'health3',tag:'Health Information', fields:[
    {id:'upsets',type:'textarea',label:"Briefly describe any severe emotional upsets you've had"},
    {id:'seenCounselor',type:'radio',label:'Have you ever seen a psychiatrist or counselor?',options:['Yes','No']},
    {id:'dsm',type:'text',label:'Any diagnosis given? And the date of your last visit?',showIf:a=>a.seenCounselor==='Yes'},
    {id:'arrested',type:'radio',label:'Have you ever been arrested?',options:['Yes','No']},
    {id:'arrestedExplain',type:'text',label:'Please explain',showIf:a=>a.arrested==='Yes'},
  ]},

  {page:'church',tag:'Spiritual', fields:[
    {id:'denom',type:'text',label:'Denominational preference',help:'Optional.'},
    {id:'attendChurch',type:'radio',label:'Do you attend church?',options:['Yes','No']},
    {id:'attendChurchWhich',type:'text',label:'Which church do you attend?',showIf:a=>a.attendChurch==='Yes'},
    {id:'isMember',type:'radio',label:'Are you a member?',options:['Yes','No'],showIf:a=>a.attendChurch==='Yes'},
    {id:'attendance',type:'radio',label:'Church attendance per month',options:['0','1','2','3','4','5','6','7','8','9','10+'],showIf:a=>a.attendChurch==='Yes'},
  ]},
  {page:'faith',tag:'Spiritual', fields:[
    {id:'believeGod',type:'radio',label:'Do you believe in God?',options:['Yes','No','Unsure']},
    {id:'christian',type:'radio',label:'Are you a Christian?',options:['Yes','No','Unsure']},
    {id:'pray',type:'radio',label:'Do you pray?',options:SCALE},
    {id:'readBible',type:'radio',label:'How often do you read the Bible?',options:SCALE},
  ]},
  {page:'faith',tag:'Spiritual', fields:[
    {id:'religiousChanges',type:'textarea',label:'Explain recent changes in your religious life, if any'},
    {id:'testimony',type:'textarea',label:'Briefly, your testimony of salvation',help:'Optional.'},
  ]},

  {page:'money',tag:'Money & time', fields:[
    {id:'debt',type:'radio',label:'Do you have significant debt?',options:['Yes','No']},
    {id:'debtAmount',type:'text',label:'If yes, about how much?',showIf:a=>a.debt==='Yes'},
    {id:'moneyStruggle',type:'radio',label:'Is money a source of struggle in your life?',options:['Yes','No']},
    {id:'hrsGames',type:'number',label:'On an average day, hours spent on games?',short:true},
    {id:'hrsInternet',half:true,type:'number',label:'…on the internet?',short:true},
    {id:'hrsSocial',half:true,type:'number',label:'…on social media?',short:true},
  ]},

];

/* ---------- full / short ---------- */
/**
 * Short PDI (Roby 12/23) = who they are, the 3 main questions, and an optional checklist. Its questions
 * ARE the Full PDI's (same ids, same wording), so the answers are already there if Full is sent later.
 * Page keys match Full's too, so a spot saved before this definition still opens.
 */
const same = (id, extra) => ({ ...SECTIONS.flatMap((s) => s.fields).find((f) => f.id === id), ...extra });
/** Asked only in Short. Full shows the counselor the phone and email from the invite or waiver. */
const CONTACT = [{id:'phone',type:'tel',label:'Cell phone'},{id:'email',type:'email',label:'Email'}];
const SHORT_STEP_NAMES = ['Your details','What brings you here','Problem checklist (optional)'];
const SHORT_STEP_OF = {you:0, issue:1,issue2:1, checklist:2};
const SHORT_SECTIONS = [
  {page:'you',tag:'Your details', fields:[same('name'), ...CONTACT]},
  {page:'issue',tag:'What brings you here', fields:[same('problem')]},
  {page:'issue2',tag:'What brings you here', fields:[same('doneAbout')]},
  {page:'issue2',tag:'What brings you here', fields:[same('wantUsToDo')]},
  {page:'checklist',tag:'Problem checklist', fields:[
    same('checklist',{optional:true,help:'Optional. Tick any that fit, or just tap Continue.'}),
    same('checklistOther'),
  ]},
];
export const PDI_KINDS = ['full', 'short'];
export const stepNames = (kind) => (kind === 'short' ? SHORT_STEP_NAMES : STEP_NAMES);
export const sectionsFor = (kind) => (kind === 'short' ? SHORT_SECTIONS : SECTIONS);
const stepOf = (kind, page) => (kind === 'short' ? SHORT_STEP_OF : STEP_OF)[page];

/** Labels, help and option lists may be functions of the answers so far. */
export const resolve = (v, answers, ctx) => (typeof v === 'function' ? v(answers, ctx) : v);
export const isRequired = (f) => !f.optional && !OPTIONAL.has(f.id);
const isBlank = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

export const visibleFields = (section, answers) =>
  (section.showIf && !section.showIf(answers)) ? [] : section.fields.filter((f) => !f.showIf || f.showIf(answers));

/** The screens this person sees, in order. Neighbouring sections with the same page key share a screen. */
export function visiblePages(kind, answers) {
  const pages = [];
  for (const section of sectionsFor(kind)) {
    if (!visibleFields(section, answers).length) continue;
    const last = pages[pages.length - 1];
    if (last && last.page === section.page) last.sections.push(section);
    else pages.push({ page: section.page, step: stepOf(kind, section.page), sections: [section] });
  }
  return pages;
}

/** Every question that applies to this person: { field, section, page }. */
export const askedFields = (kind, answers) =>
  sectionsFor(kind).flatMap((section) => visibleFields(section, answers).map((field) => ({ field, section, page: section.page })));

export const missingRequired = (kind, answers) =>
  askedFields(kind, answers).filter(({ field }) => isRequired(field) && isBlank(answers[field.id]));

/**
 * Change one answer. "None of these" clears the others and vice versa. Changing marital status
 * drops "Have you ever been" boxes the new status does not offer, so a tick made under the old
 * status can't keep its follow-up questions on screen with no visible box to untick.
 */
export function applyAnswer(answers, field, value) {
  const next = { ...answers, [field.id]: value };
  if (field.type === 'checkbox') {
    const before = answers[field.id] || [];
    const NONE = 'None of these';
    const addedNone = value.includes(NONE) && !before.includes(NONE);
    next[field.id] = addedNone ? [NONE] : value.length > 1 ? value.filter((v) => v !== NONE) : value;
  }
  return field.id === 'marital' ? pruneEverBeen(next) : next;
}

function pruneEverBeen(answers) {
  if (!Array.isArray(answers.everBeen)) return answers;
  const asked = SECTIONS.flatMap((s) => visibleFields(s, answers)).find((f) => f.id === 'everBeen');
  const allowed = asked ? resolve(asked.options, answers) : [];
  return { ...answers, everBeen: answers.everBeen.filter((v) => allowed.includes(v)) };
}

const MAX_TEXT = 8000;
/** Server side: keep only real questions, real choices and sane lengths. Unknown keys are dropped. */
export function cleanAnswers(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const fields = [...SECTIONS.flatMap((s) => s.fields), ...CONTACT];
  const out = {};
  for (const f of fields) {
    const v = src[f.id];
    if (f.type === 'checkbox') {
      if (Array.isArray(v)) out[f.id] = [...new Set(v.filter((x) => typeof x === 'string'))];
    } else if (typeof v === 'string' || typeof v === 'number') {
      out[f.id] = String(v).slice(0, MAX_TEXT);
    }
  }
  for (const f of fields) {
    if (!f.options || out[f.id] == null) continue;
    const allowed = resolve(f.options, out);
    if (Array.isArray(out[f.id])) out[f.id] = out[f.id].filter((x) => allowed.includes(x));
    else if (!allowed.includes(out[f.id])) delete out[f.id];
  }
  return pruneEverBeen(out);
}

/** What gets submitted: answers to questions that were actually asked, nothing left over from another branch. */
export function submittedAnswers(kind, answers) {
  const out = {};
  for (const { field } of askedFields(kind, answers)) if (!isBlank(answers[field.id])) out[field.id] = answers[field.id];
  return out;
}
