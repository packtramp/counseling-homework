import { Fragment, useEffect, useMemo, useState } from 'react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { applyAnswer, askedFields, isRequired, missingRequired, resolve, stepNames, visibleFields, visiblePages } from '../../../api/_lib/intakeSchema.js';
import { useIntakeDraft } from '../../hooks/useIntakeDraft';
import { intakeApi } from '../../utils/intakeApi';

function Field({ field, answers, ctx, onChange }) {
  const label = resolve(field.label, answers, ctx);
  const help = resolve(field.help, answers, ctx);
  const value = answers[field.id];
  const req = isRequired(field) && <span className="req"> *</span>;
  const helpLine = help ? <p className="help">{help}</p> : null;

  if (field.type === 'radio' || field.type === 'checkbox') {
    const multi = field.type === 'checkbox';
    const picked = multi ? value || [] : value;
    return (
      <div className="q" id={`q-${field.id}`} role={multi ? 'group' : 'radiogroup'} aria-label={label}>
        <span className="qlabel">{label}{req}</span>{helpLine}
        <div className={`opts ${field.grid ? 'grid' : 'row'}`}>
          {resolve(field.options, answers, ctx).map((o) => {
            const on = multi ? picked.includes(o) : picked === o;
            return (
              <button key={o} type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} className={`opt${multi ? '' : ' radio'}${on ? ' on' : ''}`}
                onClick={() => onChange(field, multi ? (on ? picked.filter((x) => x !== o) : [...picked, o]) : o)}>
                <span className="box">{on ? (multi ? '✓' : '●') : ''}</span><span><Breakable text={o} /></span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  const shared = { id: field.id, value: value ?? '', onChange: (e) => onChange(field, e.target.value) };
  return (
    <div className={`q${field.half ? ' half' : ''}`} id={`q-${field.id}`}>
      <label className="qlabel" htmlFor={field.id}>{label}{req}</label>{helpLine}
      {field.type === 'textarea'
        ? <textarea {...shared} maxLength={8000} className={field.tall ? 'tall' : ''} />
        : <input {...shared} maxLength={500} type={field.type} min={field.type === 'number' ? 0 : undefined} inputMode={field.type === 'number' ? 'decimal' : undefined}
            className={field.short ? 'short' : ''} placeholder={field.placeholder || ''} />}
    </div>
  );
}

/** "Memory/Confusion" may break after the slash, never inside a word. */
function Breakable({ text }) {
  return text.split('/').map((part, i) => <Fragment key={part}>{i > 0 && <>/<wbr /></>}{part}</Fragment>);
}

const show = (v) => (Array.isArray(v) ? v.join(', ') : v);

function Review({ kind, answers, ctx, onOpen }) {
  const missing = missingRequired(kind, answers);
  const groups = [];
  for (const { field, section, page } of askedFields(kind, answers)) {
    const v = answers[field.id];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    let g = groups.find((x) => x.tag === section.tag);
    if (!g) groups.push(g = { tag: section.tag, page, rows: [] });
    g.rows.push([field.id, resolve(field.label, answers, ctx), show(v)]);
  }
  return (
    <div className="rev">
      <p className="step-tag">Last step</p>
      <h2>Does this look right?</h2>
      <p className="help">This is what your counselor will see. You can go Back to fix anything.</p>
      {missing.length > 0 && (
        <div className="skipped" role="alert">
          <strong>{missing.length === 1 ? 'One question still needs an answer' : `${missing.length} questions still need an answer`}</strong>
          <span>Tap one to go to it.</span>
          <ul>{missing.map(({ field, page, section }) => (
            <li key={field.id}><button className="link" onClick={() => onOpen(page, field.id)}>{resolve(field.label, answers, ctx)}</button> <small>{section.tag}</small></li>
          ))}</ul>
        </div>
      )}
      {groups.map((g) => (
        <div className="rev-sec" key={g.tag}>
          <h3>{g.tag} <button className="link" onClick={() => onOpen(g.page)}>Edit</button></h3>
          {g.rows.map(([id, k, v]) => <div className="rev-row" key={id}><span className="k">{k}</span><span className="v">{v}</span></div>)}
        </div>
      ))}
    </div>
  );
}

const SAVE_WORDS = { saving: 'Saving…', saved: 'Saved', offline: 'Not saved yet. Check your connection.' };

/** The Personal Data Inventory, a few questions at a time. Full = 6 named steps, Short = 3. */
export default function PdiWizard({ base, status, user, profile, hold, onLeave }) {
  const { kind, sendId } = status.forms.pdi;
  const ctx = useMemo(() => ({ kind, prefilled: !!status.prefill?.name }), [kind, status.prefill?.name]);
  const { draft, state, update, save, retry } = useIntakeDraft(base, {
    name: status.prefill?.name,
    ...(kind === 'short' && { phone: status.prefill?.phone || profile?.phone, email: status.prefill?.email || user?.email }),
  });
  // The saved spot belongs to one send, so Full opened after Short starts at its own welcome page.
  const [begun, setBegun] = useState(false);
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [jump, setJump] = useState(null);
  const names = stepNames(kind);

  const [savedFor, savedPage] = (draft?.page || '').split(':');
  const spot = savedFor === sendId ? savedPage : '';
  const answers = draft?.answers;
  const pages = useMemo(() => (answers ? visiblePages(kind, answers) : []), [kind, answers]);
  const at = spot === 'review' ? pages.length : pages.findIndex((p) => p.page === spot);
  const page = pages[at];
  const step = page ? page.step : at === pages.length ? names.length - 1 : 0;

  useEffect(() => {
    if (!begun) return;
    setDoc(doc(db, `${base}/progress`), { pdiFor: sendId, step: step + 1, updatedAt: serverTimestamp() }, { merge: true })
      .catch(() => { /* only the counselor's "3 of 6" */ });
  }, [begun, base, sendId, step]);

  useEffect(() => {
    if (!jump) return;
    document.getElementById(`q-${jump}`)?.scrollIntoView({ block: 'center' });
    setJump(null);
  }, [jump, spot]);

  if (state === 'loadfail') {
    return <><main><div className="card"><h1>We couldn&apos;t open your saved answers.</h1><p className="lede">Check your connection and try again. Nothing is lost.</p></div></main>
      <div className="nav"><div className="nav-inner end"><button className="btn primary" onClick={retry}>Try again</button></div></div></>;
  }
  if (!draft) return <div className="loading">Loading...</div>;

  const open = (key, fieldId) => { setErr(''); update({ page: `${sendId}:${key}` }, true); window.scrollTo(0, 0); if (fieldId) setJump(fieldId); };
  const next = () => open(at + 1 >= pages.length ? 'review' : pages[at + 1].page);
  const change = (field, value) => update({ answers: applyAnswer(answers, field, value) });
  const submit = async () => {
    if (missingRequired(kind, answers).length) { setErr('Please answer the questions listed at the top first.'); window.scrollTo(0, 0); return; }
    setBusy(true); setErr('');
    // The server files the SAVED answers, so nothing is sent until the latest ones are confirmed saved.
    try { await save(); } catch { setErr("Your answers haven't saved yet. Check your connection and try again."); setBusy(false); return; }
    hold('pdi');
    try { await intakeApi('intake-submit'); setFinished(true); window.scrollTo(0, 0); }
    catch (e) { hold(null); setErr(e.message); }
    finally { setBusy(false); }
  };

  if (finished) {
    return (
      <>
        <main><div className="card done"><div className="check">✓</div>
          <h1>Thank you, {(answers.name || 'friend').trim().split(/\s+/)[0]}.</h1>
          <p className="lede">Your counselor has what they need to get started. They&apos;ll be in touch.</p></div></main>
        <div className="nav"><div className="nav-inner end"><button className="btn primary" onClick={onLeave}>Go to my homework</button></div></div>
      </>
    );
  }
  if (!begun || at < 0) {
    const resuming = at >= 0;
    return (
      <>
        <main><div className="card">
          <p className="step-tag">Grace Community Church · Counseling</p>
          <h1>{resuming ? 'Welcome back.' : "Let's start with your story."}</h1>
          <p className="lede">A few questions so your counselor can help well. It only asks what applies to
            you, and it saves as you go — you can stop and come back anytime.</p>
          <p className="lede small">{names.length} short steps, about {kind === 'short' ? '3' : '8–12'} minutes.</p>
          <ol className="steplist">{names.map((n, k) => <li key={n}><b>{k + 1}</b>{n}</li>)}</ol>
        </div></main>
        <div className="nav"><div className="nav-inner">
          <button className="btn ghost" onClick={onLeave}>Not now</button>
          <button className="btn primary" onClick={() => { setBegun(true); if (!resuming) open(pages[0].page); else window.scrollTo(0, 0); }}>{resuming ? 'Pick up where I left off' : 'Begin'}</button>
        </div></div>
      </>
    );
  }

  const mine = page ? pages.filter((p) => p.step === step) : [];
  const fill = page ? (mine.indexOf(page) + 0.5) / mine.length : 1;
  let lastTag = null;
  return (
    <>
      <div className="steps" role="img" aria-label={page ? `Step ${step + 1} of ${names.length}: ${names[step]}` : `All ${names.length} steps finished`}>
        {names.map((n, k) => <span key={n}><i style={{ width: `${k < step ? 100 : k === step ? fill * 100 : 0}%` }} /></span>)}
      </div>
      <main><div className="card">
        {page ? (
          <>
            <p className="step-tag">Step {step + 1} · {names[step]}</p>
            {page.sections.map((section, i) => {
              const newTag = i > 0 && section.tag !== lastTag;
              lastTag = section.tag;
              return (
                <div key={section.fields[0].id} className="sect">
                  {newTag && <p className="step-tag line">{section.tag}</p>}
                  {visibleFields(section, answers).map((f) => <Field key={f.id} field={f} answers={answers} ctx={ctx} onChange={change} />)}
                </div>
              );
            })}
          </>
        ) : <Review kind={kind} answers={answers} ctx={ctx} onOpen={open} />}
        <p className="err" role="alert">{err}</p>
      </div></main>
      <div className="nav"><div className="nav-inner">
        <button className="btn ghost" disabled={busy} onClick={() => (at === 0 ? setBegun(false) : open(pages[at - 1].page))}>Back</button>
        <span className={`count${state === 'offline' ? ' bad' : ''}`} aria-live="polite">{state !== 'offline' && page && <>Step {step + 1} of {names.length}<br /></>}<small>{SAVE_WORDS[state]}</small></span>
        {page ? <button className="btn primary" onClick={next}>Continue</button> : <button className="btn primary" disabled={busy} onClick={submit}>{busy ? 'Sending…' : 'Submit'}</button>}
      </div></div>
    </>
  );
}
