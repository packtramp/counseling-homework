import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { changedKeys, writeDraft } from '../utils/intakeDraftWrite';

const PAUSE_MS = 800;
const SLOW_MS = 8000;

/**
 * Answers + autosave, straight to the person's own draft document (no server function).
 * state: 'loading' | 'loadfail' | 'saved' | 'saving' | 'offline'. Nothing is written until the saved copy
 * has been read, so a bad connection can never replace real answers with a blank form.
 *
 * One write at a time, only the changed fields. save() resolves only when everything typed before the
 * call is confirmed written, including a write that was already on its way; otherwise it throws.
 *
 * `prefill` = answers to fill in for them where there is none yet, e.g. { name }.
 */
export function useIntakeDraft(base, prefill) {
  const [draft, setDraft] = useState(null);      // { answers, page }
  const [state, setState] = useState('loading');
  const [tries, setTries] = useState(0);
  const latest = useRef(null);
  const timer = useRef(null);
  // What this tab still has to write. `version` counts changes; `done` is the last one confirmed written.
  const mine = useRef(null);
  const path = `${base}/draft`;

  useEffect(() => {
    let live = true;
    getDoc(doc(db, path)).then((s) => {
      if (!live) return;
      const saved = s.data() || {};
      const answers = { ...(saved.answers || {}) };
      const isNew = !s.exists();
      mine.current = { keys: new Set(), page: false, version: 0, done: 0, running: null, isNew };
      for (const [id, value] of Object.entries(prefill || {})) {
        if (answers[id] || !value) continue;
        answers[id] = value;
        // On screen but not in the saved copy yet, so Submit has to write it. A new draft saves it anyway.
        if (!isNew) { mine.current.keys.add(id); mine.current.version = 1; }
      }
      latest.current = { answers, page: saved.page || '' };
      setDraft(latest.current); setState('saved');
    }).catch(() => live && setState('loadfail'));
    return () => { live = false; };
  // prefill only matters for the first load
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tries]);

  /** Start one write of everything changed so far. Only called when no other write is running. */
  const write = useCallback(() => {
    const m = mine.current;
    const { version, keys, page: moved, isNew } = m;
    const { answers, page } = latest.current;
    m.keys = new Set(); m.page = false;
    m.running = writeDraft(db, path, { answers, keys: [...keys], page: moved ? page : null, fullPage: page, isNew })
      .then(() => {
        m.done = version; m.isNew = false;
        if (m.done === m.version) setState('saved');
      }, (e) => {
        keys.forEach((k) => m.keys.add(k)); m.page ||= moved;   // still ours to write next time
        setState('offline');
        throw e;
      })
      .finally(() => { m.running = null; });
    return m.running;
  }, [path]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const m = mine.current;
    if (!m) return;
    const want = m.version;
    if (m.done >= want) return;
    setState((s) => (s === 'offline' ? s : 'saving'));
    const written = (async () => { while (m.done < want) await (m.running || write()); })();
    written.catch(() => { /* a late failure after "slow": already on screen, and retried */ });
    let slow;
    try {
      // Offline, a Firestore write waits instead of failing. Say so, rather than look saved.
      await Promise.race([written, new Promise((_, reject) => { slow = setTimeout(() => reject(new Error('slow')), SLOW_MS); })]);
    } catch (e) {
      setState('offline');
      throw e;
    } finally { clearTimeout(slow); }
  }, [write]);

  const saveSoon = useCallback((ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { save().catch(() => saveSoon(5000)); }, ms);
  }, [save]);

  const update = useCallback((change, now = false) => {
    const m = mine.current, was = latest.current;
    latest.current = { ...was, ...change };
    if (change.answers) changedKeys(was.answers, change.answers).forEach((k) => m.keys.add(k));
    if (change.page !== undefined) m.page = true;
    m.version++;
    setDraft(latest.current);
    setState((s) => (s === 'offline' ? s : 'saving')); // never say Saved about something that isn't yet
    saveSoon(now ? 0 : PAUSE_MS);
  }, [saveSoon]);

  // Leaving the tab or the page: save right away.
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden') save().catch(() => {}); };
    document.addEventListener('visibilitychange', flush);
    return () => { document.removeEventListener('visibilitychange', flush); save().catch(() => {}); };
  }, [save]);

  return { draft, state, update, save, retry: () => { setState('loading'); setTries((t) => t + 1); } };
}
