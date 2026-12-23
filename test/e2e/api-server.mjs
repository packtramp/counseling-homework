// Local stand-in for Vercel: runs the real api/ handlers against the emulators, FAKE project only.
// Every outside call (Resend, Twilio, anything) is caught here and kept in an outbox. GET /outbox, /seed.
import http from 'node:http';

const PORT = 3999, outbox = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = new URL(typeof url === 'string' ? url : url.url || String(url));
  if (['127.0.0.1', 'localhost'].includes(u.hostname)) return realFetch(url, init);
  if (u.hostname === 'api.resend.com') outbox.push(JSON.parse(init.body));
  else outbox.push({ blocked: u.hostname });
  return new Response(JSON.stringify({ id: 'fake' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
};
process.env.RESEND_API_KEY = 'fake';
const { admin, db, wipe } = await import('../server/emulator.js');

export async function seed() {
  await wipe(); outbox.length = 0;
  const user = async (who, profile) => {
    const u = await admin.auth().createUser({ email: `robdorsett+${who}@gmail.com`, password: 'secret1', emailVerified: true });
    await db.doc(`users/${u.uid}`).set({ email: `robdorsett+${who}@gmail.com`, approved: true, onboardingStep: 99, timezone: 'America/Chicago', emailReminders: true, ...profile });
    await db.doc(`counselors/${u.uid}/counselees/${u.uid}`).set({ name: profile.name, uid: u.uid, isSelf: true, status: 'active', onboardingStep: 99 });
    return u.uid;
  };
  const casey = await user('casey', { name: 'Casey Counselor', isCounselor: true });
  for (const m of ['single', 'dating', 'married', 'separated', 'divorced', 'widowed']) {
    const name = `${m[0].toUpperCase()}${m.slice(1)} Testperson`, id = `rec_${m}`;
    const uid = await user(m, { name, counselorId: casey, counseleeDocId: id });
    await db.doc(`counselors/${casey}/counselees/${id}`).set({ name, phone: '2565550100', email: `robdorsett+${m}@gmail.com`, uid, status: 'active', currentStreak: 0, onboardingStep: 99 });
  }
  await user('existing', { name: 'Existing Account', phone: '2565550188' });
  return { casey };
}

http.createServer(async (req, res) => {
  const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
  try {
    if (req.url === '/outbox') return send(200, outbox);
    if (req.url === '/seed') return send(200, await seed());
    const name = req.url.match(/^\/api\/([\w-]+)$/)?.[1];
    if (!name) return send(404, {});
    let raw = ''; for await (const c of req) raw += c;
    const { default: handler } = await import(`../../api/${name}.js`);
    let code = 200;
    await handler({ method: req.method, headers: req.headers, body: raw ? JSON.parse(raw) : {}, query: {} },
      { setHeader() {}, status(c) { code = c; return this; }, json(b) { send(code, b); return this; }, send(b) { send(code, b); }, end() { res.end(); } });
  } catch (e) { console.error(e); send(500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log(`api on ${PORT}`));
