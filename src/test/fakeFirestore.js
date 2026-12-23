// A tiny in-memory stand-in for the few Firestore calls the intake draft uses, so tests can hold a
// write open ("in flight"), fail it, or run two tabs against one document.
export const store = { docs: {}, writes: 0, gates: [], hold: false, fail: null };
export const resetStore = () => Object.assign(store, { docs: {}, writes: 0, gates: [], hold: false, fail: null });
/** Let the oldest held write reach the server. */
export const release = () => store.gates.shift()?.();

export class FieldPath { constructor(...parts) { this.parts = parts; } }
const partsOf = (p) => (p instanceof FieldPath ? p.parts : p.split('.'));
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const snap = (path) => { const data = copy(store.docs[path]); return { exists: () => data !== undefined, data: () => data }; };

async function commit(apply) {
  store.writes++;
  if (store.hold) await new Promise((go) => { store.gates.push(go); });
  if (store.fail) throw new Error(store.fail);
  apply();
}
function patch(path, args) {
  if (!store.docs[path]) throw new Error('not-found');
  const pairs = args.length === 1 ? Object.entries(args[0]) : args.reduce((all, a, i) => (i % 2 ? all : [...all, [a, args[i + 1]]]), []);
  for (const [key, value] of pairs) {
    const parts = partsOf(key), last = parts.pop();
    let at = store.docs[path];
    for (const p of parts) at = at[p] ??= {};
    at[last] = copy(value);
  }
}
export const doc = (_db, path) => ({ path });
export const serverTimestamp = () => 'now';
export const getDoc = async (ref) => snap(ref.path);
export const onSnapshot = (ref, next) => { next(snap(ref.path)); return () => {}; };
export const setDoc = (ref, data, opts) => { const d = copy(data); return commit(() => { store.docs[ref.path] = opts?.merge ? { ...store.docs[ref.path], ...d } : d; }); };
export const updateDoc = (ref, ...args) => commit(() => patch(ref.path, args));
export const runTransaction = async (_db, fn) => {
  let done;
  await commit(() => {});
  const jobs = [];
  done = await fn({
    get: async (ref) => snap(ref.path),
    set: (ref, data) => jobs.push(() => { store.docs[ref.path] = copy(data); }),
    update: (ref, ...args) => jobs.push(() => patch(ref.path, args)),
  });
  jobs.forEach((j) => j());
  return done;
};
