import { useCallback, useEffect, useRef, useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase';

const PAUSE_MS = 800;
const SLOW_MS = 8000;

/**
 * Answers + autosave, straight to the person's own draft document (no server function).
 * state: 'loading' | 'loadfail' | 'saved' | 'saving' | 'offline'. Nothing is written until the saved copy
 * has been read, so a bad connection can never replace real answers with a blank form.
 */
export function useIntakeDraft(base, prefillName) {
  const [draft, setDraft] = useState(null);      // { answers, page }
  const [state, setState] = useState('loading');
  const [tries, setTries] = useState(0);
  const latest = useRef(null);
  const dirty = useRef(false);
  const timer = useRef(null);
  const path = `${base}/draft`;

  useEffect(() => {
    let live = true;
    getDoc(doc(db, path)).then((s) => {
      if (!live) return;
      const saved = s.data() || {};
      const answers = { ...(saved.answers || {}) };
      if (!answers.name && prefillName) answers.name = prefillName;
      latest.current = { answers, page: saved.page || '' };
      setDraft(latest.current); setState('saved');
    }).catch(() => live && setState('loadfail'));
    return () => { live = false; };
  // prefillName only matters for the first load
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tries]);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    setState('saving');
    const writing = latest.current;
    let slow;
    try {
      // Offline, a Firestore write waits instead of failing. Say so, rather than look saved.
      await Promise.race([
        setDoc(doc(db, path), { ...writing, updatedAt: serverTimestamp() }),
        new Promise((_, reject) => { slow = setTimeout(() => reject(new Error('slow')), SLOW_MS); }),
      ]);
      if (!dirty.current) setState('saved');
    } catch (e) {
      dirty.current = true;
      setState('offline');
      throw e;
    } finally { clearTimeout(slow); }
  }, [path]);

  const saveSoon = useCallback((ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { save().catch(() => saveSoon(5000)); }, ms);
  }, [save]);

  const update = useCallback((change, now = false) => {
    latest.current = { ...latest.current, ...change };
    dirty.current = true;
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
