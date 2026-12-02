// WhatsApp bot logic against an in-memory Postgres (PGlite) with a fake WhatsApp port.
// Poll votes are encrypted exactly like WhatsApp clients do, so decryption is really exercised.
// No network, no WhatsApp number, no production data.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { aesEncryptGCM, hmacSign, proto } from 'baileys';
import { createTestDatabase, neonHttpHandler, isFixtureDatabaseRequest, rows, FIXTURE_DATABASE_URL } from './pglite-neon.mjs';

const pg = await createTestDatabase();
process.env.DATABASE_URL = FIXTURE_DATABASE_URL;
process.env.BOT_URL = 'http://bot.fixture/'; process.env.BOT_SECRET = 'segredo-de-teste';
globalThis.botTestAdmin = null;
const output = path.resolve('.sites-runtime/verify-bot-bundle.mjs');
await build({
  stdin: { contents: `
    export * as outbox from './bot/outbox'; export * as authState from './bot/auth-state'; export * as votes from './bot/votes'; export * as identity from './bot/identity'; export * as verify from './bot/verify';
    export * as shared from './lib/bot-shared'; export * as auction from './lib/auction'; export * as photo from './lib/reduce-photo';
    export {POST as account} from './app/api/account/[action]/route'; export {GET as me} from './app/api/account/route';
    export {GET as staffBot} from './app/api/staff/bot/route'; export {POST as staffCommand} from './app/api/staff/bot/[action]/route';`,
    resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: output, external: ['baileys', 'pino', 'qrcode'],
  plugins: [{ name: 'test-runtime', setup(b) {
    b.onResolve({ filter: /(?:^|\/)admin-auth$/ }, () => ({ path: 'admin', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export async function getAdmin(){return globalThis.botTestAdmin;}' }));
  } }], logLevel: 'silent' });
const m = await import(pathToFileURL(output).href);
const originalFetch = globalThis.fetch;
// Fake worker HTTP endpoint (wake-up and health), as the site sees it.
const botFixture = { up: true, connected: true, wakes: 0, badAuth: 0 };
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (isFixtureDatabaseRequest(url)) return neonHttpHandler(pg, new Request(String(input), init));
  if (url.host === 'bot.fixture') {
    if (!botFixture.up) throw new TypeError('fetch failed');
    if (new Headers(init.headers).get('authorization') !== 'Bearer segredo-de-teste') { botFixture.badAuth++; return new Response('', { status: 401 }); }
    if (url.pathname === '/wake' && init.method === 'POST') { botFixture.wakes++; return Response.json({ ok: true }, { status: 202 }); }
    if (url.pathname === '/health') return Response.json({ ok: true, connected: botFixture.connected });
  }
  throw new Error(`Unexpected network call: ${input}`);
};

// ---------- helpers ----------
const BOT_PN = '5511900000001@s.whatsapp.net', BOT_LID = '99990000001@lid', GROUP = '120363000000000001@g.us';
const sha = v => createHash('sha256').update(v).digest();
/** Encrypts a vote the way a WhatsApp client does (mirror of Baileys' decryptPollVote). */
function encryptVote({ secret, pollMsgId, creatorJid, voterJid, options }) {
  const sign = Buffer.concat([Buffer.from(pollMsgId), Buffer.from(creatorJid), Buffer.from(voterJid), Buffer.from('Poll Vote'), new Uint8Array([1])]);
  const key = hmacSign(sign, hmacSign(secret, new Uint8Array(32), 'sha256'), 'sha256');
  const iv = randomBytes(12);
  const plain = proto.Message.PollVoteMessage.encode({ selectedOptions: options.map(o => sha(o)) }).finish();
  return { encPayload: aesEncryptGCM(plain, key, iv, Buffer.from(`${pollMsgId}\u0000${voterJid}`)), encIv: iv };
}
let voteSeq = 0;
function vote(poll, { signVoter, signCreator = BOT_PN, voterJids, options, at = Date.now(), pushName, secret }) {
  const enc = encryptVote({ secret: secret || Buffer.from(poll.secret, 'base64'), pollMsgId: poll.message_id, creatorJid: signCreator, voterJid: signVoter, options });
  return m.votes.recordVote({ pollMessageId: poll.message_id, voteMessageId: `VOTE${++voteSeq}`, voterJids, votedAt: at, pushName, ...enc }, [BOT_PN, BOT_LID]);
}
class FakeWhatsApp {
  sent = []; failNext = 0; loggedOut = false; members = ['5511911111111@s.whatsapp.net', '22220000001@lid'];
  async #record(kind, jid, data) { if (this.failNext > 0) { this.failNext--; throw new Error('timed out'); } const id = `MSG${this.sent.length + 1}`; this.sent.push({ kind, jid, id, ...data }); return { id, message: JSON.stringify({ kind }) }; }
  sendText(jid, text, mentions) { return this.#record('text', jid, { text, mentions }); }
  sendImage(jid, url, caption, mentions) { return this.#record('image', jid, { url, caption, mentions }); }
  sendVideo(jid, url, caption, mentions) { return this.#record('video', jid, { url, caption, mentions }); }
  async sendPoll(jid, poll) { return { ...await this.#record('poll', jid, { poll }), creatorJid: BOT_PN }; }
  async groupMembers() { return this.members; }
  async logout() { this.loggedOut = true; }
}
const origin = 'https://fixture.example';
let ip = 0;
async function call(handler, method, pathname, { body, cookie, params = {}, from = origin } = {}) {
  const headers = { 'x-real-ip': `10.1.0.${++ip % 250}` };
  if (from) headers.origin = from;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await handler(new Request(origin + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve(params) });
  return { status: response.status, data: await response.json(), cookie: (response.headers.get('set-cookie') || '').split(';')[0] };
}
const account = (action, body, cookie) => call(m.account, 'POST', `/api/account/${action}`, { body, cookie, params: { action } });

try {
  // ---------- outbox ----------
  const wa = new FakeWhatsApp();
  assert.equal(await m.outbox.runOnce(wa), false, 'nothing queued');
  await m.shared.enqueueText(GROUP, { text: 'Bem-vindos!', mentionAll: true });
  assert.ok(m.shared.pollOptionsError('x', ['a'])); assert.equal(m.shared.pollOptionsError('x', ['a', 'b']), null);
  await assert.rejects(m.shared.enqueuePoll(GROUP, 'Dup', ['R$ 10', 'R$ 10']));
  await assert.rejects(m.shared.enqueuePoll(GROUP, 'Muitas', Array.from({ length: 13 }, (_, i) => `R$ ${i}`)));
  const { pollId } = await m.shared.enqueuePoll(GROUP, 'Pikachu — lance', ['R$ 10', 'R$ 12', 'R$ 14']);
  assert.equal(await m.outbox.runOnce(wa), true);
  assert.deepEqual(wa.sent[0].mentions, wa.members, 'marcar todos mentions every member');
  assert.equal(await m.outbox.runOnce(wa), true);
  const pollSent = wa.sent[1];
  assert.equal(pollSent.kind, 'poll'); assert.equal(pollSent.poll.selectableCount, 1);
  const [pollRow] = await rows(pg, 'SELECT * FROM polls WHERE id=$1', [pollId]);
  assert.equal(pollRow.message_id, pollSent.id); assert.equal(pollRow.creator_jid, BOT_PN);
  assert.equal(Buffer.from(pollSent.poll.messageSecret).toString('base64'), pollRow.secret, 'the stored secret is the one sent');
  assert.equal(await m.outbox.sentMessage(pollSent.id), JSON.stringify({ kind: 'poll' }), 'sent message kept for re-send requests');
  // Retry with backoff, then give up after 5 attempts.
  const failing = await m.shared.enqueueText(GROUP, { text: 'vai falhar' });
  wa.failNext = 99;
  for (let i = 1; i <= 5; i++) {
    await pg.query('UPDATE bot_outbox SET send_after=0 WHERE id=$1', [failing]);
    assert.equal(await m.outbox.runOnce(wa), true);
    const [r] = await rows(pg, 'SELECT status, attempts, error FROM bot_outbox WHERE id=$1', [failing]);
    assert.equal(r.attempts, i); assert.equal(r.status, i < 5 ? 'pending' : 'failed'); assert.equal(r.error, 'timed out');
  }
  wa.failNext = 0;
  // A command whose lease expired (worker died mid-send) is taken again; a poll is never published twice.
  const again = await m.shared.enqueuePoll(GROUP, 'Eevee — lance', ['R$ 5', 'R$ 6']);
  await m.outbox.claimNext();
  await pg.query("UPDATE polls SET message_id='ALREADY' WHERE id=$1", [again.pollId]);
  assert.equal(await m.outbox.runOnce(wa, Date.now()), false, 'lease still valid');
  assert.equal(await m.outbox.runOnce(wa, Date.now() + 200_000), true, 'expired lease is reclaimed');
  assert.equal(wa.sent.filter(s => s.poll?.name === 'Eevee — lance').length, 0, 'not sent again');
  assert.equal((await rows(pg, 'SELECT status FROM bot_outbox WHERE id=$1', [again.outboxId]))[0].status, 'sent');
  // Dedupe key: the same logical command is queued once.
  await m.shared.enqueueText(GROUP, { text: 'Faltam 1h' }, { dedupeKey: 'evento-1:1h' });
  await m.shared.enqueueText(GROUP, { text: 'Faltam 1h' }, { dedupeKey: 'evento-1:1h' });
  assert.equal((await rows(pg, "SELECT count(*)::int AS n FROM bot_outbox WHERE dedupe_key='evento-1:1h'"))[0].n, 1);
  await m.shared.enqueueLogout();
  while (await m.outbox.runOnce(wa)) { /* drain */ }
  assert.equal(wa.loggedOut, true);
  // Next due command: nothing queued → null; a scheduled one → its time.
  assert.equal(await m.outbox.nextDueAt(), null);
  const later = Date.now() + 3_600_000;
  await m.shared.enqueueText(GROUP, { text: 'agendada' }, { sendAfter: later });
  assert.equal(await m.outbox.nextDueAt(), later);
  await pg.query("DELETE FROM bot_outbox WHERE status='pending'");
  // Switching numbers while disconnected (e.g. banned): the worker takes the request without WhatsApp.
  assert.equal(await m.outbox.takeLogoutRequests(), false, 'no pending switch');
  const switch1 = await m.shared.enqueueLogout(), switch2 = await m.shared.enqueueLogout();
  assert.equal(await m.outbox.takeLogoutRequests(), true);
  assert.equal((await rows(pg, "SELECT count(*)::int AS n FROM bot_outbox WHERE id IN ($1,$2) AND status='sent'", [switch1, switch2]))[0].n, 2, 'every queued switch is done');
  assert.equal(await m.outbox.takeLogoutRequests(), false, 'taken once');
  await m.shared.enqueueText(GROUP, { text: 'depois' });
  assert.equal(await m.outbox.takeLogoutRequests(), false, 'messages are left for when it reconnects');
  while (await m.outbox.runOnce(wa)) { /* drain */ }

  // ---------- card: front, back, extra media, then the poll (always in this order) ----------
  {
    const blob = name => `https://loja123.public.blob.vercel-storage.com/cartas/${name}`;
    const card = await m.shared.enqueueCard(GROUP, {
      caption: '#07 Charizard ex', front: blob('frente-a1.jpg'), back: blob('verso-b2.png'), media: { url: blob('midia-c3.mp4'), video: true },
      pollName: 'Charizard — lance', pollOptions: ['R$ 50', 'R$ 55'],
    });
    assert.equal(card.outboxIds.length, 4);
    await m.shared.enqueueText(GROUP, { text: 'outra mensagem' });
    const from = wa.sent.length;
    wa.failNext = 1;
    assert.equal(await m.outbox.runOnce(wa), true); // front fails once → retried later
    const [front] = await rows(pg, 'SELECT status, send_after FROM bot_outbox WHERE id=$1', [card.outboxIds[0]]);
    assert.equal(front.status, 'pending');
    while (await m.outbox.runOnce(wa)) { /* drain */ }
    assert.deepEqual(wa.sent.slice(from).map(s => s.kind), ['text'], 'the rest of the card waits for the front photo');
    assert.equal(await m.outbox.nextDueAt(), Number(front.send_after), 'waiting commands do not count as due');
    await pg.query('UPDATE bot_outbox SET send_after=0 WHERE id=$1', [card.outboxIds[0]]);
    while (await m.outbox.runOnce(wa)) { /* drain */ }
    const sent = wa.sent.slice(from + 1);
    assert.deepEqual(sent.map(s => s.kind), ['image', 'image', 'video', 'poll']);
    assert.deepEqual(sent.map(s => s.caption), ['#07 Charizard ex', 'Verso', undefined, undefined]);
    assert.equal(sent[0].url, blob('frente-a1.jpg')); assert.equal(sent[3].poll.name, 'Charizard — lance');
    // Only front + poll; the photo never goes through → the poll is not published alone.
    const alone = await m.shared.enqueueCard(GROUP, { front: blob('frente-d4.webp'), pollName: 'Mew — lance', pollOptions: ['R$ 5', 'R$ 6'] });
    assert.equal(alone.outboxIds.length, 2);
    const before = wa.sent.length;
    wa.failNext = 5;
    for (let i = 0; i < 5; i++) {
      await pg.query('UPDATE bot_outbox SET send_after=0 WHERE id=$1', [alone.outboxIds[0]]);
      assert.equal(await m.outbox.runOnce(wa), true);
    }
    assert.equal(await m.outbox.runOnce(wa), false);
    const failed = await rows(pg, 'SELECT status, error FROM bot_outbox WHERE id IN ($1,$2) ORDER BY created_at', alone.outboxIds);
    assert.deepEqual(failed.map(r => r.status), ['failed', 'failed']); assert.match(failed[1].error, /anterior/);
    assert.equal(wa.sent.length, before); assert.equal(await m.outbox.nextDueAt(), null);
    assert.equal(m.shared.storedMediaUrl('https://evil.example/x.jpg'), false);
    assert.equal(m.shared.storedMediaUrl('http://loja123.public.blob.vercel-storage.com/x.jpg'), false);
    assert.equal(m.shared.storedMediaUrl(blob('x.exe')), false);
    await assert.rejects(m.shared.enqueueCard(GROUP, { front: blob('f.jpg'), pollName: 'X', pollOptions: ['A'] }));
  }

  // ---------- card form → poll title and options ----------
  {
    const a = m.auction;
    // Photo reduction: longest side fits 1600 px, proportions kept, never enlarged.
    assert.deepEqual(m.photo.fitSize(4000, 3000), { width: 1600, height: 1200 }); assert.deepEqual(m.photo.fitSize(3000, 4000), { width: 1200, height: 1600 });
    assert.deepEqual(m.photo.fitSize(800, 600), { width: 800, height: 600 }); assert.deepEqual(m.photo.fitSize(20000, 10), { width: 1600, height: 1 });
    assert.equal(a.parseMoney('50'), 5000); assert.equal(a.parseMoney('R$ 50,5'), 5050); assert.equal(a.parseMoney('1.250,00'), 125000); assert.equal(a.parseMoney('12.5'), 1250);
    for (const bad of ['', 'abc', '0', '-5', '1,234', '10,5,0']) assert.equal(a.parseMoney(bad), null, bad);
    assert.equal(a.formatMoney(5000), 'R$ 50'); assert.equal(a.formatMoney(5050), 'R$ 50,50'); assert.equal(a.formatMoney(125000), 'R$ 1.250');
    assert.deepEqual(a.bidOptions(5000, 500), ['R$ 50', 'R$ 55', 'R$ 60', 'R$ 65', 'R$ 70 (arremate)']);
    assert.equal(a.suggestedIncrement(1500), 100); assert.equal(a.suggestedIncrement(5000), 200); assert.equal(a.suggestedIncrement(12000), 500);
    const title = a.pollTitle({ language: 'PT', name: '  Charizard  ex 223/197 ', condition: 'NM', baseCents: 12000 });
    assert.equal(title, 'PT · Charizard ex 223/197 (NM) - Liga R$ 120');
    assert.equal(m.shared.pollOptionsError(title, a.bidOptions(5000, 500)), null, 'what the form writes is a valid poll');
    assert.equal(m.shared.pollOptionsError(a.pollTitle({ language: 'JP', name: 'x'.repeat(150), condition: 'HP', baseCents: 99999999 }), a.bidOptions(100000000, 100000000)), null, 'longest inputs still fit');
  }

  // ---------- WhatsApp session (keys in memory, written back later) ----------
  {
    const count = async () => (await rows(pg, 'SELECT count(*)::int AS n FROM bot_auth'))[0].n;
    const auth = await m.authState.loadPostgresAuthState();
    assert.ok(auth.state.creds.noiseKey, 'fresh credentials');
    await auth.saveCreds();
    assert.equal(await count(), 1, 'credentials are written at once');
    const key = { keyPair: { public: Buffer.from('pub'), private: Buffer.from('priv') }, keyId: 7 };
    await auth.state.keys.set({ 'pre-key': { 1: key, 2: key }, session: { 'ana.0': Buffer.from('s1') } });
    assert.equal(await count(), 1, 'key changes stay in memory');
    assert.ok(auth.pendingSince() > 0);
    const got = await auth.state.keys.get('pre-key', ['1', '3']);
    assert.deepEqual(Object.keys(got), ['1']); assert.ok(Buffer.isBuffer(got[1].keyPair.public), 'binary values survive');
    await Promise.all([auth.flush(), auth.flush()]);
    assert.equal(await count(), 4); assert.equal(auth.pendingSince(), 0);
    await auth.state.keys.set({ 'pre-key': { 1: null } });
    assert.deepEqual(await auth.state.keys.get('pre-key', ['1']), {}, 'deleted in memory at once');
    await auth.flush();
    assert.equal(await count(), 3, 'deletion written on flush');
    const reloaded = await m.authState.loadPostgresAuthState();
    assert.equal(reloaded.state.creds.noiseKey.public.toString('hex'), auth.state.creds.noiseKey.public.toString('hex'), 'same pairing after a restart');
    assert.equal((await reloaded.state.keys.get('session', ['ana.0']))['ana.0'].toString(), 's1');
    await reloaded.state.keys.set({ session: { 'bia.0': Buffer.from('s2') } });
    await reloaded.clear();
    assert.equal(await count(), 0, 'logout forgets everything'); assert.equal(reloaded.pendingSince(), 0);
    await reloaded.flush();
    assert.equal(await count(), 0, 'nothing pending after clear');
  }

  // ---------- votes ----------
  const poll = (await rows(pg, 'SELECT * FROM polls WHERE id=$1', [pollId]))[0];
  const ana = '5511911111111@s.whatsapp.net';
  assert.equal(await vote(poll, { signVoter: ana, voterJids: [ana + ''], options: ['R$ 12'], pushName: 'Ana TCG' }), 'recorded');
  let [ev] = await rows(pg, 'SELECT e.*, p.name FROM poll_vote_events e JOIN participants p ON p.id=e.participant_id ORDER BY received_at');
  assert.deepEqual(JSON.parse(ev.selected), ['R$ 12']); assert.equal(ev.voter_phone, '5511911111111'); assert.equal(ev.name, 'Ana TCG', 'profile created from the vote');
  // Device suffix in the key is normalized before decrypting.
  assert.equal(await vote(poll, { signVoter: ana, voterJids: ['5511911111111:23@s.whatsapp.net'], options: ['R$ 14'] }), 'recorded');
  // LID group: signed with LIDs; the phone comes from participantAlt.
  const bruno = '33330000001@lid', brunoPn = '5521922222222@s.whatsapp.net';
  assert.equal(await vote(poll, { signVoter: bruno, signCreator: BOT_LID, voterJids: [bruno, brunoPn], options: ['R$ 10'], pushName: 'Bruno' }), 'recorded');
  [ev] = await rows(pg, "SELECT * FROM poll_vote_events WHERE voter_jid=$1", [bruno]);
  assert.equal(ev.voter_phone, '5521922222222', 'LID voter resolved through the alternate id');
  // LID only, number unknown: kept, then filled in when the mapping is learned.
  const carla = '44440000001@lid';
  assert.equal(await vote(poll, { signVoter: carla, signCreator: BOT_LID, voterJids: [carla], options: ['R$ 10'] }), 'recorded');
  assert.equal((await rows(pg, 'SELECT voter_phone, participant_id FROM poll_vote_events WHERE voter_jid=$1', [carla]))[0].voter_phone, null);
  await m.identity.learnLid(carla, '5531933333333@s.whatsapp.net');
  [ev] = await rows(pg, 'SELECT voter_phone, participant_id FROM poll_vote_events WHERE voter_jid=$1', [carla]);
  assert.equal(ev.voter_phone, '5531933333333'); assert.ok(ev.participant_id);
  // Removing the vote is an empty selection, recorded as an event.
  assert.equal(await vote(poll, { signVoter: bruno, signCreator: BOT_LID, voterJids: [bruno, brunoPn], options: [] }), 'recorded');
  assert.deepEqual(JSON.parse((await rows(pg, 'SELECT selected FROM poll_vote_events WHERE voter_jid=$1 ORDER BY voted_at DESC, received_at DESC LIMIT 1', [bruno]))[0].selected), []);
  // Same vote message twice, unknown poll, wrong key.
  const enc = encryptVote({ secret: Buffer.from(poll.secret, 'base64'), pollMsgId: poll.message_id, creatorJid: BOT_PN, voterJid: ana, options: ['R$ 10'] });
  const replay = { pollMessageId: poll.message_id, voteMessageId: 'REPLAY', voterJids: [ana], votedAt: Date.now(), ...enc };
  assert.equal(await m.votes.recordVote(replay, [BOT_PN]), 'recorded');
  assert.equal(await m.votes.recordVote(replay, [BOT_PN]), 'duplicate');
  assert.equal(await m.votes.recordVote({ ...replay, pollMessageId: 'NOPE', voteMessageId: 'X1' }, [BOT_PN]), 'unknown_poll');
  assert.equal(await vote(poll, { signVoter: ana, voterJids: [ana], options: ['R$ 10'], secret: randomBytes(32) }), 'undecryptable');
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM poll_vote_events'))[0].n, 6);

  // ---------- staff panel ----------
  assert.equal((await call(m.staffBot, 'GET', '/api/staff/bot', { from: null })).status, 401);
  globalThis.botTestAdmin = { id: 'primary-admin', email: 'equipe@example.test', version: 1 };
  await pg.query(`INSERT INTO bot_groups (jid,subject,size,bot_is_admin,updated_at) VALUES ($1,'Grupo de teste',3,1,1)`, [GROUP]);
  await pg.query(`INSERT INTO bot_status (id,state,phone,heartbeat_at,updated_at) VALUES ('main','open','5511900000001',$1,$1)`, [Date.now()]);
  const panel = await call(m.staffBot, 'GET', '/api/staff/bot', { from: null });
  assert.equal(panel.status, 200); assert.equal(panel.data.status.online, true, 'worker answers /health');
  botFixture.connected = false;
  assert.equal((await call(m.staffBot, 'GET', '/api/staff/bot', { from: null })).data.status.online, true, 'running while waiting for the QR code is not "offline"');
  botFixture.up = false;
  assert.equal((await call(m.staffBot, 'GET', '/api/staff/bot', { from: null })).data.status.online, false, 'worker unreachable');
  botFixture.up = true; botFixture.connected = true;
  const savedUrl = process.env.BOT_URL; process.env.NODE_ENV = 'production'; delete process.env.BOT_URL;
  assert.equal((await call(m.staffBot, 'GET', '/api/staff/bot', { from: null })).data.status.online, null, 'not configured');
  process.env.BOT_URL = savedUrl; delete process.env.NODE_ENV;
  const tally = Object.fromEntries(panel.data.polls.find(p => p.id === pollId).tally.map(t => [t.option, t.voters.length]));
  // Current choices: Ana → R$ 10 (latest, REPLAY), Bruno removed, Carla → R$ 10.
  assert.deepEqual(tally, { 'R$ 10': 2, 'R$ 12': 0, 'R$ 14': 0 });
  assert.ok(panel.data.history.some(h => h.selected.length === 0), 'removal visible in history');
  // Polls are listed 5 per page, newest first; the vote history covers every poll.
  {
    const page = async n => (await call(m.staffBot, 'GET', `/api/staff/bot${n === undefined ? '' : `?pollsPage=${n}`}`, { from: null })).data;
    const before = (await page()).pollsTotal;
    for (let i = 0; i < 12 - before; i++) await m.shared.enqueuePoll(GROUP, `Paginação ${i}`, ['A', 'B']);
    const first = await page(), second = await page(2), third = await page(3);
    assert.equal(first.pollsTotal, 12); assert.equal(first.pollsPages, 3); assert.equal(first.pollsPage, 1);
    assert.deepEqual([first.polls.length, second.polls.length, third.polls.length], [5, 5, 2]);
    const seen = [...first.polls, ...second.polls, ...third.polls].map(p => p.id);
    assert.equal(new Set(seen).size, 12, 'no poll repeated or skipped across pages');
    assert.ok(first.polls[0].created_at >= first.polls[4].created_at && first.polls[4].created_at >= second.polls[0].created_at, 'newest first');
    assert.equal((await page(99)).pollsPage, 3, 'past the end → last page');
    for (const bad of ['0', '-1', 'abc', '1.5']) assert.equal((await page(bad)).pollsPage, 1, bad);
    const oldest = [first, second, third].find(d => d.polls.some(p => p.id === pollId));
    assert.ok(oldest.polls.find(p => p.id === pollId).tally.some(t => t.voters.length > 0), 'votes shown on whatever page the poll is');
    assert.ok(third.history.length > 0, 'history does not depend on the page');
    await pg.query("DELETE FROM bot_outbox WHERE payload LIKE '%pollId%' AND id IN (SELECT o.id FROM bot_outbox o JOIN polls p ON o.payload LIKE '%' || p.id || '%' WHERE p.name LIKE 'Paginação %')");
    await pg.query("DELETE FROM polls WHERE name LIKE 'Paginação %'");
  }
  const command = (action, body, from) => call(m.staffCommand, 'POST', `/api/staff/bot/${action}`, { body, params: { action }, from });
  assert.equal((await command('text', { groupJid: GROUP, text: 'oi' }, 'https://evil.example')).status, 403);
  assert.equal((await command('text', { groupJid: '120363999@g.us', text: 'oi' })).status, 400, 'unknown group');
  assert.equal((await command('poll', { groupJid: GROUP, name: 'X', options: ['A', 'A'] })).status, 400);
  assert.equal((await command('poll', { groupJid: GROUP, name: 'Mew — lance', options: ['R$ 50', 'R$ 55'] })).status, 201);
  assert.equal((await command('text', { groupJid: GROUP, text: 'Leilão às 20h', mentionAll: true })).status, 201);
  assert.equal((await command('nope', {})).status, 404);
  assert.equal(botFixture.wakes, 2, 'each queued command wakes the worker'); assert.equal(botFixture.badAuth, 0);
  botFixture.up = false;
  assert.equal((await command('text', { groupJid: GROUP, text: 'robô fora do ar' })).status, 201, 'queued even if the worker is down');
  botFixture.up = true;
  {
    const blob = name => `https://loja123.public.blob.vercel-storage.com/cartas/${name}`;
    const cardBody = { groupJid: GROUP, caption: 'Pikachu 025', front: blob('frente-1.jpg'), back: blob('verso-1.jpg'), media: blob('midia-1.mp4'), name: 'Pikachu — lance', options: ['R$ 10', 'R$ 12'] };
    assert.equal((await command('card', { ...cardBody, front: 'https://evil.example/frente.jpg' })).status, 400, 'only files from our storage');
    assert.equal((await command('card', { ...cardBody, front: blob('video.mp4') })).status, 400, 'front must be a photo');
    assert.equal((await command('card', { ...cardBody, front: undefined })).status, 400, 'front is required');
    assert.equal((await command('card', { ...cardBody, options: ['R$ 10'] })).status, 400);
    const wakes = botFixture.wakes, queuedBefore = (await rows(pg, 'SELECT count(*)::int AS n FROM bot_outbox'))[0].n;
    const ok = await command('card', cardBody);
    assert.equal(ok.status, 201, JSON.stringify(ok.data)); assert.equal(ok.data.outboxIds.length, 4);
    assert.equal(botFixture.wakes, wakes + 1);
    assert.equal((await command('card', { ...cardBody, back: undefined, media: undefined })).data.outboxIds.length, 2, 'back and extra media are optional');
    assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM bot_outbox'))[0].n, queuedBefore + 6);
    const chain = await rows(pg, 'SELECT kind, after_id, payload FROM bot_outbox WHERE id = ANY($1) ORDER BY created_at', [ok.data.outboxIds]);
    assert.deepEqual(chain.map(c => c.kind), ['image', 'image', 'image', 'poll']);
    assert.deepEqual(chain.map(c => c.after_id), [null, ...ok.data.outboxIds.slice(0, 3)]);
    assert.equal(JSON.parse(chain[2].payload).video, true);
  }
  globalThis.botTestAdmin = null;
  assert.equal((await command('text', { groupJid: GROUP, text: 'oi' })).status, 401);

  // ---------- WhatsApp confirmation ----------
  const pw = 'senha-de-teste-1';
  const signup = await account('signup', { name: 'Ana Colecionadora', email: 'ana@example.test', phone: '(11) 91111-1111', password: pw, acceptTerms: true });
  assert.equal(signup.status, 201);
  // The bot made a profile for 5511911111111 from votes; block it to check that the block survives the merge.
  await pg.query("UPDATE participants SET status='blocked', notes='Não pagou leilão #3' WHERE phone='5511911111111'");
  const stubId = (await rows(pg, "SELECT id FROM participants WHERE phone='5511911111111'"))[0].id;
  await pg.query("DELETE FROM bot_status");
  assert.equal((await account('phone-code', {}, signup.cookie)).status, 503, 'bot never connected');
  await pg.query(`INSERT INTO bot_status (id,state,phone,heartbeat_at,updated_at) VALUES ('main','open','5511900000001',$1,$1)`, [Date.now()]);
  const codeRes = await account('phone-code', {}, signup.cookie);
  assert.equal(codeRes.status, 200, JSON.stringify(codeRes.data));
  const { code } = codeRes.data;
  assert.equal(codeRes.data.botOnline, true);
  assert.match(code, /^\d{6}$/); assert.equal(codeRes.data.link, `https://wa.me/5511900000001?text=${encodeURIComponent(`Meu código PokéCofre é ${code}`)}`);
  assert.equal(await m.verify.handlePrivateText('5511911111111', 'oi, tudo bem?'), null, 'no code → silent');
  assert.equal(await m.verify.handlePrivateText(null, code), m.verify.replies.unknownNumber);
  assert.equal(await m.verify.handlePrivateText('5511955555555', code), m.verify.replies.invalid, 'code from another number');
  const wrong = code === '000000' ? '111111' : '000000';
  assert.equal(await m.verify.handlePrivateText('5511911111111', wrong), m.verify.replies.invalid);
  assert.equal((await rows(pg, 'SELECT attempts FROM phone_verifications'))[0].attempts, 1);
  assert.equal(await m.verify.handlePrivateText('5511911111111', `Meu código PokéCofre é ${code}`), m.verify.replies.done('Ana Colecionadora'));
  const [ana2] = await rows(pg, "SELECT * FROM participants WHERE email='ana@example.test'");
  assert.equal(ana2.phone, '5511911111111'); assert.equal(ana2.pending_phone, null);
  assert.equal(ana2.status, 'blocked', 'block on the number carries over'); assert.equal(ana2.notes, 'Não pagou leilão #3');
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM participants WHERE id=$1', [stubId]))[0].n, 0, 'bot-made profile merged');
  assert.equal((await rows(pg, "SELECT count(*)::int AS n FROM poll_vote_events WHERE voter_phone='5511911111111' AND participant_id=$1", [ana2.id]))[0].n, 3, 'her votes moved to the account');
  assert.equal((await account('phone-code', {}, signup.cookie)).status, 409, 'already confirmed');
  assert.equal(await m.verify.handlePrivateText('5511911111111', code), m.verify.replies.invalid, 'code is single use');

  // Number already confirmed on another account → refused.
  const other = await account('signup', { name: 'Outra Pessoa', email: 'outra@example.test', phone: '11 91111-1111', password: pw, acceptTerms: true });
  const otherCode = (await account('phone-code', {}, other.cookie)).data.code;
  assert.equal(await m.verify.handlePrivateText('5511911111111', otherCode), m.verify.replies.taken);
  assert.equal((await rows(pg, "SELECT phone FROM participants WHERE email='outra@example.test'"))[0].phone, null);
  // Expiry and attempt limit.
  const bia = await account('signup', { name: 'Bia Treinadora', email: 'bia@example.test', phone: '11 97777-6666', password: pw, acceptTerms: true });
  const biaCode = (await account('phone-code', {}, bia.cookie)).data.code;
  assert.equal(await m.verify.handlePrivateText('5511977776666', biaCode, Date.now() + 31 * 60_000), m.verify.replies.invalid, 'expired');
  const biaBad = biaCode === '123456' ? '654321' : '123456';
  for (let i = 0; i < 5; i++) await m.verify.handlePrivateText('5511977776666', biaBad);
  assert.equal(await m.verify.handlePrivateText('5511977776666', biaCode), m.verify.replies.invalid, 'locked after 5 wrong codes');
  const fresh = (await account('phone-code', {}, bia.cookie)).data.code;
  assert.equal(await m.verify.handlePrivateText('5511977776666', fresh), m.verify.replies.done('Bia Treinadora'), 'a new code works');

  console.log('PASS: fila (marcar todos, enquete com segredo próprio, nova tentativa e desistência, lease expirado sem duplicar enquete, deduplicação, desconectar), votos cifrados (número, LID com alternativo, LID sem número preenchido depois, sufixo de aparelho, voto removido, repetição, enquete desconhecida, chave errada), sessão do WhatsApp em memória (gravação posterior, exclusão, recarga, limpeza), próximo envio agendado, painel da equipe (apuração atual, histórico, CSRF, grupos, validação, robô no ar via HTTP, acordar o robô após cada comando) e confirmação do WhatsApp (código de uso único, número errado, expiração, limite, fusão com perfil criado pelo robô mantendo bloqueio, número já usado).');
} finally {
  globalThis.fetch = originalFetch;
  await pg.close();
}
