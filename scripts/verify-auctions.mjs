// Auctions and messages against an in-memory Postgres (PGlite) with a fake WhatsApp port:
// draft → scheduled → running → finished, who wins, audited corrections, and the message queue.
// No network, no WhatsApp number, no production data.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createTestDatabase, neonHttpHandler, isFixtureDatabaseRequest, rows, FIXTURE_DATABASE_URL } from './pglite-neon.mjs';

const pg = await createTestDatabase();
process.env.DATABASE_URL = FIXTURE_DATABASE_URL;
delete process.env.BOT_URL; process.env.NODE_ENV = 'production'; // no worker to wake in this test
const ADMIN = { id: 'primary-admin', email: 'equipe@example.test', version: 1 };
globalThis.botTestAdmin = ADMIN;
const output = path.resolve('.sites-runtime/verify-auctions-bundle.mjs');
await build({
  stdin: { contents: `
    export * as outbox from './bot/outbox'; export * as engine from './lib/auction-engine'; export * as rules from './lib/auction';
    export * as messages from './lib/messages'; export * as time from './lib/time'; export * as vault from './lib/vault';
    export {GET as list, POST as save} from './app/api/staff/auctions/route';
    export {GET as detail, DELETE as remove} from './app/api/staff/auctions/[id]/route';
    export {POST as action, GET as exportSheet} from './app/api/staff/auctions/[id]/[action]/route';
    export {GET as messageList, POST as messageSave} from './app/api/staff/messages/route';
    export {POST as messageAction} from './app/api/staff/messages/[id]/[action]/route';
    export {GET as people} from './app/api/staff/participants/route'; export * as importer from './lib/auction-import';
    export {GET as clients} from './app/api/staff/clients/route'; export {GET as client, POST as clientSave} from './app/api/staff/clients/[id]/route';
    export {GET as overview} from './app/api/staff/overview/route'; export {GET as home} from './app/api/staff/home/route'; export {GET as health} from './app/api/staff/health/route';`,
    resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: output, external: ['baileys', 'pino', 'qrcode'],
  plugins: [{ name: 'test-runtime', setup(b) {
    b.onResolve({ filter: /(?:^|\/)admin-auth$/ }, () => ({ path: 'admin', namespace: 'fixture' }));
    b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: 'export async function getAdmin(){return globalThis.botTestAdmin;} export async function renewSession(){return null;}' }));
  } }], logLevel: 'silent' });
const m = await import(pathToFileURL(output).href);
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  if (isFixtureDatabaseRequest(url)) return neonHttpHandler(pg, new Request(String(input), init));
  throw new Error(`Unexpected network call: ${input}`);
};

const GROUP = '120363000000000001@g.us', BOT_PN = '5511900000001@s.whatsapp.net';
class FakeWhatsApp {
  sent = []; failNext = 0;
  async #record(kind, jid, data) { if (this.failNext > 0) { this.failNext--; throw new Error('timed out'); } const id = `MSG${this.sent.length + 1}`; this.sent.push({ kind, jid, id, ...data }); return { id }; }
  sendText(jid, text, mentions) { return this.#record('text', jid, { text, mentions }); }
  sendImage(jid, url, caption, mentions) { return this.#record('image', jid, { url, caption, mentions }); }
  sendVideo(jid, url, caption) { return this.#record('video', jid, { url, caption }); }
  async sendPoll(jid, poll) { return { ...await this.#record('poll', jid, { poll }), creatorJid: BOT_PN }; }
  async groupMembers() { return ['5511911111111@s.whatsapp.net']; }
  async logout() {}
}
const origin = 'https://fixture.example';
async function call(handler, method, pathname, { body, params = {}, from = origin } = {}) {
  const headers = {};
  if (from) headers.origin = from;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const response = await handler(new Request(origin + pathname, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve(params) });
  return { status: response.status, data: await response.json() };
}
const save = body => call(m.save, 'POST', '/api/staff/auctions', { body });
const act = (id, action, body = {}) => call(m.action, 'POST', `/api/staff/auctions/${id}/${action}`, { body, params: { id, action } });
const detail = async id => (await call(m.detail, 'GET', `/api/staff/auctions/${id}`, { params: { id } })).data;
const blob = name => `https://store1.public.blob.vercel-storage.com/${name}`;
const drain = async (wa, now) => { while (await m.outbox.runOnce(wa, now)); };
let voteSeq = 0;
/** A vote as the bot records it (decryption is covered by verify-bot.mjs). */
async function vote(pollId, person, selected, at) {
  await pg.query('INSERT INTO poll_vote_events (id,poll_id,vote_message_id,voter_jid,voter_phone,participant_id,selected,voted_at,received_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [randomUUID(), pollId, `VOTE${++voteSeq}`, person.jid, person.phone ?? null, person.id ?? null, JSON.stringify(selected), at, at + 5]);
}

try {
  await pg.query("INSERT INTO admin_accounts (id,email,password_hash,recovery_hash,created_at) VALUES ($1,$2,'x','y',1)", [ADMIN.id, ADMIN.email]);
  await pg.query("INSERT INTO bot_groups (jid,subject,size,bot_is_admin,updated_at) VALUES ($1,'Leilões',40,1,1)", [GROUP]);
  const people = {};
  for (const [key, name, phone] of [['ana', 'Ana', '5511911110001'], ['bia', 'Bia', '5511911110002'], ['caio', 'Caio', '5511911110003']]) {
    people[key] = { id: `p-${key}`, name, phone, jid: `${phone}@s.whatsapp.net` };
    await pg.query('INSERT INTO participants (id,name,phone,created_at,updated_at) VALUES ($1,$2,$3,1,1)', [people[key].id, name, phone]);
  }
  const hidden = { jid: '77770000001@lid' }; // voted from a number WhatsApp hides: no participant profile

  // ---------- pure rules ----------
  const { rules, time } = m;
  assert.equal(rules.gradeError('PSA', '9'), null); assert.equal(rules.gradeError('PSA', '8,5'), null);
  assert.ok(rules.gradeError('PSA', '9.5'), 'PSA has no 9.5'); assert.equal(rules.gradeError('BGS', '9.5'), null); assert.equal(rules.gradeError('CGC', '9.5'), null);
  assert.ok(rules.gradeError('BGS', '9.3')); assert.equal(rules.gradeError('ACE', '9.3'), null); assert.ok(rules.gradeError('PSA', '11')); assert.ok(rules.gradeError('PSA', 'dez'));
  assert.equal(rules.cardTitle({ name: 'Charizard ex', number: '223/197', language: 'PT', kind: 'graded', grader: 'BGS', grade: '9.5', baseCents: 120000 }), 'PT · Charizard ex 223/197 (BGS 9.5) - eBay R$ 1.200', 'a graded card quotes eBay');
  assert.equal(rules.cardTitle({ name: 'Charizard ex', number: '223/197', language: 'PT', kind: 'raw', condition: 'NM', baseCents: 120000 }), 'PT · Charizard ex 223/197 (NM) - Liga R$ 1.200', 'a raw card quotes Liga');
  assert.match(rules.cardProblem({ name: 'Mew', language: 'PT', kind: 'graded', grader: 'PSA', grade: '9' }), /eBay/); assert.match(rules.cardProblem({ name: 'Mew', language: 'PT', kind: 'raw', condition: 'NM' }), /Liga/);
  const opts = rules.bidOptions(5000, 500);
  const bid = (voterKey, option, votedAt, id = `${voterKey}${votedAt}`) => ({ id, voterKey, selected: option === null ? [] : [opts[option]], votedAt });
  assert.equal(rules.standing(opts, [], null).leader, null);
  assert.equal(rules.standing(opts, [bid('a', 1, 10), bid('b', 1, 5)].sort((x, y) => x.votedAt - y.votedAt), null).leader.bid.voterKey, 'b', 'same value: first vote wins');
  assert.equal(rules.standing(opts, [bid('b', 1, 5), bid('a', 2, 10)], null).leader.bid.voterKey, 'a', 'higher value wins');
  assert.equal(rules.standing(opts, [bid('a', 4, 5), bid('b', 4, 6), bid('c', 3, 1)], null).leader.bid.voterKey, 'a', 'first on the 5th option takes the card');
  assert.equal(rules.standing(opts, [bid('a', 4, 5), bid('b', 2, 6), bid('a', null, 7)], null).leader.bid.voterKey, 'b', 'a removed vote does not count');
  assert.equal(rules.standing(opts, [bid('a', 1, 5), bid('b', 4, 50)], 20).leader.bid.voterKey, 'a', 'votes after the end are ignored');
  const sp = time.spToMs('2026-11-26', '23:30');
  assert.equal(new Date(sp).toISOString(), '2026-11-27T02:30:00.000Z', 'São Paulo is UTC-3');
  assert.deepEqual(time.spParts(sp), { date: '2026-11-26', time: '23:30' }); assert.equal(time.spToMs('2026-02-30', '10:00'), null);

  // ---------- draft ----------
  const tomorrow = time.spParts(Date.now() + 24 * 3600_000).date;
  const card = (name, extra = {}) => ({ id: randomUUID(), name, number: '001/100', language: 'PT', kind: 'raw', condition: 'NM', baseCents: 12000, startCents: 5000, incrementCents: 500, frontUrl: blob(`cartas/${name}-f.jpg`), backUrl: blob(`cartas/${name}-v.jpg`), ...extra });
  const cards = [card('Pikachu'), card('Mew', { kind: 'graded', condition: null, grader: 'PSA', grade: '9', backUrl: null }), card('Eevee'), card('Onix', { frontUrl: null })];
  globalThis.botTestAdmin = null;
  assert.equal((await save({ name: 'x' })).status, 401, 'staff only');
  globalThis.botTestAdmin = ADMIN;
  assert.equal((await call(m.save, 'POST', '/api/staff/auctions', { body: { name: 'x' }, from: 'https://evil.example' })).status, 403, 'CSRF');
  assert.equal((await save({ name: '' })).status, 400);
  const created = await save({ name: 'Leilão de quinta', cards: [cards[0]] });
  assert.equal(created.status, 201);
  const id = created.data.id;
  assert.equal((await act(id, 'schedule')).status, 400, 'a draft without group and date cannot be scheduled');
  const full = { id, name: 'Leilão de quinta', groupJid: GROUP, date: tomorrow, time: '20:00', spoilers: [blob('leiloes/s1.jpg'), blob('leiloes/s2.jpg')], cards };
  assert.equal((await save(full)).status, 200);
  let view = await detail(id);
  assert.deepEqual(view.cards.map(c => c.name), ['Pikachu', 'Mew', 'Eevee', 'Onix'], 'cards keep the saved order');
  assert.equal(view.auction.ends_at, time.spToMs(tomorrow, '23:30'), 'bids close at 23:30 of the publication day by default');
  assert.equal(view.cards[1].condition, null); assert.equal(view.cards[1].state, 'PSA 9');
  const blocked = await act(id, 'schedule');
  assert.equal(blocked.status, 400); assert.match(blocked.data.error, /Carta 4 \(Onix\): envie a foto da frente/);
  cards.pop(); [cards[0], cards[1]] = [cards[1], cards[0]]; // remove the incomplete card and reorder
  await save({ ...full, cards });

  // ---------- schedule, back to draft, schedule again ----------
  assert.equal((await act(id, 'schedule')).status, 200);
  assert.equal((await act(id, 'schedule')).status, 409, 'cannot be scheduled twice');
  assert.equal((await save({ ...full, cards })).status, 409, 'a scheduled auction is not editable');
  const queued = await rows(pg, "SELECT kind, origin, send_after FROM bot_outbox ORDER BY created_at");
  assert.deepEqual(queued.map(q => q.kind), ['image', 'image', 'image', 'poll', 'image', 'image', 'poll', 'image', 'image', 'poll', 'text'], 'spoilers, each card with its poll, and the 30-minute notice');
  assert.ok(queued.slice(0, 10).every(q => Number(q.send_after) === time.spToMs(tomorrow, '20:00')));
  assert.equal(Number(queued[10].send_after), time.spToMs(tomorrow, '23:00'), 'the notice goes out 30 minutes before the end');
  assert.equal((await act(id, 'unschedule')).status, 200);
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM bot_outbox'))[0].n, 0, 'back to draft empties the queue');
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM polls'))[0].n, 0);
  assert.equal((await act(id, 'unschedule')).status, 409);
  assert.equal((await act(id, 'schedule')).status, 200);

  // ---------- publication ----------
  const startsAt = time.spToMs(tomorrow, '20:00'), endsAt = time.spToMs(tomorrow, '23:30');
  const wa = new FakeWhatsApp();
  await drain(wa, startsAt - 60_000);
  assert.equal(wa.sent.length, 0, 'nothing goes out before the scheduled time');
  await m.engine.settleAuctions(startsAt - 60_000);
  assert.equal((await detail(id)).auction.status, 'scheduled');
  assert.equal(await m.engine.nextAuctionEventAt(), startsAt);
  await drain(wa, startsAt + 1000);
  assert.deepEqual(wa.sent.map(s => s.kind), ['image', 'image', 'image', 'poll', 'image', 'image', 'poll', 'image', 'image', 'poll']);
  assert.equal(wa.sent[0].caption, 'Leilão de quinta'); assert.equal(wa.sent[2].caption, 'Mew 001/100 · PSA 9');
  assert.equal(wa.sent[3].poll.name, 'PT · Mew 001/100 (PSA 9) - eBay R$ 120');
  assert.deepEqual(wa.sent[3].poll.values, ['R$ 50', 'R$ 55', 'R$ 60', 'R$ 65', 'R$ 70 (arremate)']);
  await m.engine.settleAuctions(startsAt + 2000);
  view = await detail(id);
  assert.equal(view.auction.status, 'running'); assert.ok(view.cards.every(c => c.status === 'open' && c.published));
  assert.equal(await m.engine.nextAuctionEventAt(), endsAt);
  assert.equal((await act(id, 'unschedule')).status, 409, 'too late to go back to draft');

  // ---------- votes ----------
  const [mew, pikachu, eevee] = view.cards;
  const t = startsAt + 60_000, { ana, bia, caio } = people;
  // Mew: Bia and Ana on the same value (Bia first), then Caio takes the 5th option; a late vote is ignored.
  await vote(mew.poll_id, bia, [opts[1]], t + 1000); await vote(mew.poll_id, ana, [opts[1]], t + 2000);
  await vote(mew.poll_id, caio, [opts[4]], t + 3000); await vote(mew.poll_id, ana, [opts[4]], t + 4000);
  await vote(mew.poll_id, bia, [opts[4]], endsAt + 1000);
  // Pikachu: Ana bids high and removes the vote; the hidden number holds the best vote in force.
  await vote(pikachu.poll_id, ana, [opts[3]], t + 1000); await vote(pikachu.poll_id, hidden, [opts[2]], t + 2000);
  await vote(pikachu.poll_id, bia, [opts[2]], t + 3000); await vote(pikachu.poll_id, ana, [], t + 4000);
  // A blocked participant votes on the closing option before everyone: it is recorded but never wins.
  const dani = { id: 'p-dani', phone: '5511911110009', jid: '5511911110009@s.whatsapp.net' };
  await pg.query("INSERT INTO participants (id,name,phone,status,created_at,updated_at) VALUES ($1,'Dani',$2,'blocked',1,1)", [dani.id, dani.phone]);
  await vote(pikachu.poll_id, dani, [opts[4]], t + 500);
  // Group notice when someone votes on the closing option: once per card, never for a blocked vote.
  const messageId = async pollId => (await rows(pg, 'SELECT message_id FROM polls WHERE id=$1', [pollId]))[0].message_id;
  assert.equal(await m.engine.announceBuyout(await messageId(pikachu.poll_id), t + 5000), false);
  assert.equal(await m.engine.announceBuyout(await messageId(mew.poll_id), t + 5000), true);
  assert.equal(await m.engine.announceBuyout(await messageId(mew.poll_id), t + 6000), false, 'said only once');
  await drain(wa, t + 7000);
  assert.equal(wa.sent.at(-1).text, '🔨 *Mew 001/100*: @5511911110003 votou no arremate (R$ 70).'); assert.deepEqual(wa.sent.at(-1).mentions, [caio.jid]);
  await drain(wa, endsAt - 29 * 60_000);
  assert.match(wa.sent.at(-1).text, /Faltam 30 minutos para o encerramento de \*Leilão de quinta\*\. Os lances valem até as 23:30\./);
  view = await detail(id);
  assert.equal(view.summary.provisional, true);
  assert.equal(view.cards[0].winner.name, 'Caio'); assert.equal(view.cards[0].final_cents, 7000); assert.equal(view.cards[0].provisional, true);
  assert.equal(view.cards[1].winner.key, hidden.jid); assert.equal(view.cards[1].final_cents, 6000);
  assert.equal(view.cards[0].bids, 4, 'the late vote is not a bid'); assert.equal(view.cards[0].events.length, 5); assert.equal(view.cards[0].events[4].late, true);
  assert.equal((await act(id, 'award', { cardId: mew.id, participantId: ana.id, amountCents: 7000, reason: 'teste' })).status, 409, 'no corrections while running');
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM auction_awards'))[0].n, 0, 'nothing is final before the end');

  // ---------- end ----------
  await m.engine.settleAuctions(endsAt + 1);
  await m.engine.settleAuctions(endsAt + 2); // closing twice changes nothing
  await drain(wa, endsAt + 10);
  assert.equal(wa.sent.length, 13, 'ten publications, the two notices and one result message');
  assert.equal(wa.sent.at(-1).text, '🏁 *Leilão de quinta* encerrado! Resultado:\n\n1. Mew 001/100: R$ 70, @5511911110003\n2. Pikachu 001/100: R$ 60, participante com número oculto\n3. Eevee 001/100: sem lances');
  assert.deepEqual(wa.sent.at(-1).mentions, [caio.jid]);
  view = await detail(id);
  assert.equal(view.auction.status, 'finished');
  assert.deepEqual(view.cards.map(c => c.status), ['sold', 'sold', 'unsold']);
  assert.deepEqual(view.summary, { provisional: false, total_cents: 13000, published: 3, sold: 2, unsold: 1, sold_percent: 66.7, average_cents: 6500, participants: 4, buyers: 2 });
  assert.deepEqual(view.buyers.map(b => [b.name, b.count, b.total_cents]), [['Caio', 1, 7000], [null, 1, 6000]]);
  const awards = await rows(pg, 'SELECT source, vote_event_id FROM auction_awards');
  assert.ok(awards.length === 2 && awards.every(a => a.source === 'bot' && a.vote_event_id));
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM polls WHERE closed_at IS NOT NULL'))[0].n, 3);
  assert.equal(await m.engine.nextAuctionEventAt(), null);
  const blockedVote = view.cards[1].events.find(e => e.who === dani.id);
  assert.equal(blockedVote.blocked, true); assert.equal(view.cards[1].bids, 3, 'a blocked vote is not a bid');
  // Next in line if the buyer gives up: Ana also voted on the closing option of Mew, after Caio.
  assert.deepEqual([view.cards[0].runner_up.person.name, view.cards[0].runner_up.amount_cents], ['Ana', 7000]);
  assert.deepEqual([view.cards[1].runner_up.person.name, view.cards[1].runner_up.amount_cents], ['Bia', 6000]);
  assert.equal(view.cards[2].runner_up, null);
  const sheet = await (await m.exportSheet(new Request(`${origin}/api/staff/auctions/${id}/export`), { params: Promise.resolve({ id, action: 'export' }) })).text();
  assert.match(sheet, /"1";"Mew";"001\/100";"PT";"PSA 9";"50,00";"4";"Arrematada";"Caio";"'\+5511911110003";"70,00"/);
  assert.match(sheet, /"3";"Eevee";"001\/100";.*"Não arrematada";"";"";""/);
  // A copy starts as a draft with the same cards and no dates.
  const copied = await act(id, 'duplicate');
  assert.equal(copied.status, 201);
  const copy = await detail(copied.data.id);
  assert.deepEqual([copy.auction.name, copy.auction.status, copy.auction.starts_at, copy.cards.length, copy.cards[0].name, copy.cards[0].poll_id, copy.cards[0].status], ['Cópia de Leilão de quinta', 'draft', null, 3, 'Mew', null, 'pending']);
  assert.equal((await save({ id: copied.data.id, name: 'Cópia editada', cards: copy.cards.map(c => ({ id: c.id, name: c.name })) })).status, 200, 'the copy is an ordinary draft');
  await call(m.remove, 'DELETE', `/api/staff/auctions/${copied.data.id}`, { params: { id: copied.data.id } });
  const listed = (await call(m.list, 'GET', '/api/staff/auctions')).data.auctions[0];
  assert.deepEqual([listed.cards, listed.sold, listed.total_cents, listed.subject], [3, 2, 13000, 'Leilões']);

  // ---------- audited corrections ----------
  const votesBefore = (await rows(pg, 'SELECT count(*)::int AS n FROM poll_vote_events'))[0].n;
  assert.equal((await act(id, 'award', { cardId: mew.id, amountCents: 6500, reason: '' })).status, 400, 'a reason is required');
  assert.equal((await act(id, 'award', { cardId: mew.id, amountCents: 6500, reason: 'Combinado com o comprador' })).status, 200); // amount only
  assert.equal((await act(id, 'award', { cardId: mew.id, amountCents: 6500, reason: 'Nada mudou' })).status, 400);
  assert.equal((await act(id, 'award', { cardId: pikachu.id, participantId: bia.id, amountCents: 6000, reason: 'Número oculto era da Bia' })).status, 200); // buyer only
  assert.equal((await act(id, 'award', { cardId: eevee.id, amountCents: 5000, reason: 'Venda direta' })).status, 400, 'a manual award needs a buyer');
  assert.equal((await act(id, 'award', { cardId: eevee.id, participantId: ana.id, amountCents: 5000, reason: 'Venda direta após o leilão' })).status, 200); // manual
  assert.equal((await act(id, 'remove-award', { cardId: mew.id, reason: 'Comprador desistiu' })).status, 200);
  assert.equal((await act(id, 'remove-award', { cardId: mew.id, reason: 'De novo' })).status, 400);
  view = await detail(id);
  assert.deepEqual(view.cards.map(c => [c.status, c.winner?.name ?? null, c.final_cents, c.source]), [['unsold', null, null, null], ['sold', 'Bia', 6000, 'staff'], ['sold', 'Ana', 5000, 'staff']]);
  assert.deepEqual(view.summary.total_cents, 11000); assert.equal(view.summary.sold, 2); assert.equal(view.summary.buyers, 2);
  assert.deepEqual(view.audit.map(a => a.action).reverse(), ['change_amount', 'change_winner', 'manual_award', 'remove_award']);
  const first = view.audit.at(-1);
  assert.deepEqual([first.admin_email, first.before.buyer, first.before.amount_cents, first.after.amount_cents, first.reason], [ADMIN.email, 'Caio', 7000, 6500, 'Combinado com o comprador']);
  assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM poll_vote_events'))[0].n, votesBefore, 'the original votes are never changed');
  assert.equal((await call(m.people, 'GET', '/api/staff/participants?q=bi')).data.participants[0].name, 'Bia');
  assert.equal((await call(m.people, 'GET', '/api/staff/participants?q=911110003')).data.participants[0].name, 'Caio');

  // ---------- cancel and delete ----------
  assert.equal((await act(id, 'cancel')).status, 409, 'a finished auction cannot be cancelled');
  const other = (await save({ name: 'Leilão cancelado', groupJid: GROUP, date: tomorrow, time: '21:00', cards: [card('Snorlax')] })).data.id;
  assert.equal((await call(m.remove, 'DELETE', `/api/staff/auctions/${id}`, { params: { id } })).status, 409, 'history is kept');
  await act(other, 'schedule');
  assert.equal((await act(other, 'cancel')).status, 200);
  assert.deepEqual((await rows(pg, "SELECT DISTINCT status FROM bot_outbox WHERE origin LIKE 'card:%' AND sent_at IS NULL")).map(r => r.status), ['cancelled']);
  await drain(wa, time.spToMs(tomorrow, '22:00'));
  assert.equal(wa.sent.length, 13, 'a cancelled auction publishes nothing');
  const draft = (await save({ name: 'Rascunho' })).data.id;
  assert.equal((await call(m.remove, 'DELETE', `/api/staff/auctions/${draft}`, { params: { id: draft } })).status, 200);

  // ---------- messages ----------
  const msave = body => call(m.messageSave, 'POST', '/api/staff/messages', { body });
  const mact = (mid, action) => call(m.messageAction, 'POST', `/api/staff/messages/${mid}/${action}`, { body: {}, params: { id: mid, action } });
  const mlist = async () => (await call(m.messageList, 'GET', '/api/staff/messages')).data.messages;
  const status = async mid => (await mlist()).find(x => x.id === mid).status;
  const later = Date.now() + 2 * 3600_000, at = time.spParts(later);
  assert.equal((await msave({ intent: 'send', body: 'Oi' })).status, 400, 'a group is required to send');
  assert.equal((await msave({ intent: 'send', groupJid: GROUP })).status, 400, 'an empty message is not sent');
  const d1 = (await msave({ intent: 'draft', body: '*Rascunho*' })).data.id;
  assert.equal(await status(d1), 'draft');
  wa.sent.length = 0;
  // Text + two images + a multiple-choice poll, sent now.
  const poll = { name: 'Qual dia?', options: ['Quinta', 'Sexta', ''], multiple: true };
  const sentNow = (await msave({ id: d1, intent: 'send', groupJid: GROUP, body: '*Leilão* hoje', mentionAll: true, images: [blob('mensagens/a.jpg'), blob('mensagens/b.jpg')], poll })).data.id;
  assert.equal(await status(sentNow), 'sending');
  assert.equal((await msave({ id: d1, intent: 'send', groupJid: GROUP, body: 'de novo' })).status, 409, 'a sent message is not sent again');
  await drain(wa, Date.now() + 1000);
  assert.deepEqual(wa.sent.map(s => s.kind), ['image', 'image', 'poll']);
  assert.equal(wa.sent[0].caption, '*Leilão* hoje'); assert.equal(wa.sent[0].mentions.length, 1);
  assert.equal(wa.sent[2].poll.selectableCount, 0, 'multiple answers'); assert.deepEqual(wa.sent[2].poll.values, ['Quinta', 'Sexta']);
  assert.equal(await status(sentNow), 'sent');
  // A long text goes on its own, before the image.
  wa.sent.length = 0;
  await msave({ intent: 'send', groupJid: GROUP, body: 'x'.repeat(1500), images: [blob('mensagens/c.jpg')] });
  await drain(wa, Date.now() + 1000);
  assert.deepEqual(wa.sent.map(s => [s.kind, s.caption]), [['text', undefined], ['image', undefined]]);
  // Scheduled: edited (re-queued once), then cancelled.
  assert.equal((await msave({ intent: 'schedule', groupJid: GROUP, body: 'x', date: '2020-01-01', time: '10:00' })).status, 400, 'not in the past');
  const sched = (await msave({ intent: 'schedule', groupJid: GROUP, body: 'Amanhã tem leilão', date: at.date, time: at.time })).data.id;
  assert.equal(await status(sched), 'scheduled');
  wa.sent.length = 0; await drain(wa, Date.now() + 1000);
  assert.equal(wa.sent.length, 0, 'waits for its time');
  assert.equal((await msave({ id: sched, intent: 'schedule', groupJid: GROUP, body: 'Amanhã tem leilão às 20h', date: at.date, time: at.time })).status, 200);
  assert.equal((await rows(pg, "SELECT count(*)::int AS n FROM bot_outbox WHERE origin=$1", [`message:${sched}`]))[0].n, 1, 'editing does not duplicate the send');
  await drain(wa, later + 60_000);
  assert.deepEqual(wa.sent.map(s => s.text), ['Amanhã tem leilão às 20h']);
  assert.equal(await status(sched), 'sent');
  assert.equal((await mact(sched, 'cancel')).status, 409, 'already sent');
  const sched2 = (await msave({ intent: 'schedule', groupJid: GROUP, body: 'Será cancelada', date: at.date, time: at.time, poll: { name: 'Vem?', options: ['Sim', 'Não'] } })).data.id;
  assert.equal((await mact(sched2, 'cancel')).status, 200);
  assert.equal(await status(sched2), 'cancelled');
  wa.sent.length = 0; await drain(wa, later + 120_000);
  assert.equal(wa.sent.length, 0, 'a cancelled message is never sent');
  assert.equal((await rows(pg, "SELECT count(*)::int AS n FROM polls WHERE name='Vem?'"))[0].n, 0);
  // Failure: the reason is shown and a new attempt sends only what is missing.
  const failing = (await msave({ intent: 'send', groupJid: GROUP, body: 'Vai falhar', images: [blob('mensagens/d.jpg'), blob('mensagens/e.jpg')] })).data.id;
  wa.failNext = 0; await m.outbox.runOnce(wa, Date.now() + 1000); // first image goes out
  wa.failNext = 99;
  for (let i = 1, now = Date.now() + 2000; i <= 5; i++) { await m.outbox.runOnce(wa, now); now += 10_000 * 2 ** i + 1000; }
  const failed = (await mlist()).find(x => x.id === failing);
  assert.equal(failed.status, 'failed'); assert.equal(failed.error, 'timed out');
  assert.equal((await mact(sentNow, 'retry')).status, 409);
  assert.equal((await mact(failing, 'retry')).status, 200);
  assert.equal(await status(failing), 'sending');
  wa.failNext = 0; wa.sent.length = 0; await drain(wa, Date.now() + 400_000);
  assert.deepEqual(wa.sent.map(s => s.url), [blob('mensagens/e.jpg')], 'only the missing image is sent');
  assert.equal(await status(failing), 'sent');
  assert.equal((await mact(failing, 'delete')).status, 409);
  const d2 = (await msave({ intent: 'draft', body: 'apagar' })).data.id;
  assert.equal((await mact(d2, 'delete')).status, 200);
  // Templates are kept to be copied: saved, edited and deleted, but never sent.
  const template = (await msave({ intent: 'template', groupJid: GROUP, body: '*Regras do leilão*' })).data.id;
  assert.equal(await status(template), 'template');
  assert.equal((await msave({ id: template, intent: 'template', body: '*Regras* atualizadas' })).status, 200);
  assert.equal((await msave({ id: template, intent: 'send', groupJid: GROUP, body: 'x' })).status, 409, 'a template itself is never sent');
  assert.equal((await msave({ id: d1, intent: 'template', body: 'x' })).status, 404, 'a sent message does not become a template');
  wa.sent.length = 0; await drain(wa, Date.now() + 500_000);
  assert.equal(wa.sent.length, 0);
  assert.equal((await mact(template, 'delete')).status, 200);

  // ---------- clients, overview, health ----------
  const clients = (await call(m.clients, 'GET', '/api/staff/clients')).data.clients;
  assert.deepEqual(clients.slice(0, 2).map(c => [c.name, c.awards, c.total_cents]), [['Bia', 1, 6000], ['Ana', 1, 5000]], 'biggest buyers first');
  assert.equal((await call(m.clients, 'GET', '/api/staff/clients?q=dan')).data.clients[0].status, 'blocked');
  const client = (await call(m.client, 'GET', `/api/staff/clients/${bia.id}`, { params: { id: bia.id } })).data;
  assert.deepEqual([client.client.name, client.cards.length, client.cards[0].name, client.cards[0].auction_name, client.cards[0].state, client.activity.auctions, client.sample], ['Bia', 1, 'Pikachu', 'Leilão de quinta', 'pending', 1, false]);
  const setClient = body => call(m.clientSave, 'POST', `/api/staff/clients/${bia.id}`, { body, params: { id: bia.id } });
  assert.equal((await setClient({ status: 'blocked', notes: 'Não pagou o último leilão' })).status, 200);
  assert.equal((await setClient({ status: 'banido' })).status, 400);
  const blockedNow = (await call(m.client, 'GET', `/api/staff/clients/${bia.id}`, { params: { id: bia.id } })).data.client;
  assert.deepEqual([blockedNow.status, blockedNow.notes], ['blocked', 'Não pagou o último leilão']);
  await setClient({ status: 'active' });
  assert.equal((await call(m.client, 'GET', `/api/staff/clients/${bia.id}`, { params: { id: bia.id } })).data.client.notes, 'Não pagou o último leilão', 'notes are kept when only the status changes');
  const overview = (await call(m.overview, 'GET', '/api/staff/overview')).data;
  assert.deepEqual([overview.totals.auctions, overview.totals.sold, overview.totals.total_cents, overview.totals.buyers], [1, 2, 11000, 2]);
  assert.deepEqual([overview.months.length, overview.months[0].month, overview.months[0].total_cents], [1, tomorrow.slice(0, 7), 11000]);
  assert.equal(overview.disputed[0].name, 'Mew'); assert.equal(overview.disputed[0].bids, 4);
  assert.deepEqual(overview.buyers.map(b => [b.name, b.cards, b.total_cents]), [['Bia', 1, 6000], ['Ana', 1, 5000]], 'everyone who bought, biggest total first');
  const [result] = overview.auctions;
  assert.deepEqual([overview.auctions.length, result.name, result.cards, result.sold, result.total_cents, result.base_cents, result.buyers], [1, 'Leilão de quinta', 3, 2, 11000, 24000, 2]);
  assert.deepEqual([result.bids, result.participants], [overview.totals.bids, overview.totals.participants], 'with one auction, its bids and people are the totals');
  assert.deepEqual(overview.top.map(c => [c.name, c.amount_cents, c.buyer]), [['Pikachu', 6000, 'Bia'], ['Eevee', 5000, 'Ana']]);
  assert.deepEqual(overview.kinds.map(k => [k.kind, k.cards, k.sold]), [['raw', 2, 2], ['graded', 1, 0]]); assert.equal(overview.sample, false);
  // Payments: staff confirms what was paid; a paid card is in the buyer's vault, and the confirmation can be undone while it is there.
  assert.deepEqual([overview.totals.paid_cents, overview.totals.pending_cents, overview.totals.vault_cards], [0, 11000, 0]);
  const award = client.cards[0].id, biaCard = async () => (await call(m.client, 'GET', `/api/staff/clients/${bia.id}`, { params: { id: bia.id } })).data.cards[0];
  assert.equal((await setClient({ payment: { awardIds: [award], paid: true } })).status, 200);
  assert.deepEqual([(await biaCard()).state, (await biaCard()).paid_by], ['vault', ADMIN.email]);
  assert.equal((await setClient({ payment: { awardIds: [award], paid: true } })).status, 409, 'nothing left to confirm');
  assert.equal((await setClient({ payment: { awardIds: [randomUUID()], paid: true } })).status, 409, 'a card of somebody else is not touched');
  const paidRows = (await call(m.clients, 'GET', '/api/staff/clients')).data.clients;
  assert.deepEqual(paidRows.slice(0, 2).map(c => [c.name, c.pending_cents, c.vault_cards]), [['Bia', 0, 1], ['Ana', 5000, 0]]);
  const paidOverview = (await call(m.overview, 'GET', '/api/staff/overview')).data.totals;
  assert.deepEqual([paidOverview.paid_cents, paidOverview.pending_cents, paidOverview.vault_cards, paidOverview.shipped_cards], [6000, 5000, 1, 0]);
  const home = (await call(m.home, 'GET', '/api/staff/home')).data;
  assert.deepEqual([home.auctions[0].name, home.auctions[0].sold, home.totals.pending_cents, home.totals.pending_cards, home.totals.vault_cards], ['Leilão de quinta', 2, 5000, 1, 1]);
  assert.deepEqual(home.sample, { auctions: false, growth: false });
  assert.deepEqual(home.growth.map(g => [g.subject, g.size, g.points.length, g.points[0].size]), [['Leilões', 40, 1, 40]], 'opening the home records the size of each group today');
  assert.equal((await setClient({ payment: { awardIds: [award], paid: false } })).status, 200);
  assert.equal((await biaCard()).state, 'pending');
  // Vault → shipment: only paid cards of the buyer, with a freight quote for exactly what was paid; giving up returns the cards.
  const buyer = { id: bia.id, name: 'Bia Teste', cpf: '52998224725', phone: '5511911110002', pending_phone: null };
  const addressId = randomUUID(), quoteOwner = randomUUID();
  const quote = async cents => { const q = randomUUID(); await pg.query('INSERT INTO quotes VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [q, quoteOwner, '01001000', 'PAC', 5, 1800, 200, 2400, cents, Date.now() + 600000]); return q; };
  await pg.query("INSERT INTO addresses (id,participant_id,label,recipient,cep,street,number,district,city,state,is_default,created_at,updated_at) VALUES ($1,$2,'Casa','Bia Teste','01001000','Praça da Sé','1','Sé','São Paulo','SP',1,$3,$3)", [addressId, bia.id, Date.now()]);
  const ship = (awardIds, quoteId, key = randomUUID()) => m.vault.createVaultShipment(buyer, { awardIds, addressId, quoteId }, key, quoteOwner);
  await assert.rejects(ship([award], await quote(6000)), /cofre/, 'an unpaid card cannot be shipped');
  await setClient({ payment: { awardIds: [award], paid: true } });
  await assert.rejects(ship([award], await quote(9999)), /cotação/, 'the declared value is what was paid for the cards, whatever the browser says');
  const anaAward = (await rows(pg, 'SELECT id FROM auction_awards WHERE participant_id=$1', [ana.id]))[0].id;
  await assert.rejects(ship([anaAward], await quote(5000)), /cofre/, 'a card of another buyer cannot be shipped');
  const shipKey = randomUUID(), goodQuote = await quote(6000), shipment = await ship([award], goodQuote, shipKey);
  assert.equal(shipment.status, 'aguardando_pagamento'); assert.deepEqual(await ship([award], goodQuote, shipKey), shipment, 'the same request twice is one order');
  assert.equal((await biaCard()).state, 'shipping');
  assert.equal((await setClient({ payment: { awardIds: [award], paid: false } })).status, 409, 'a card in a shipment stays paid');
  await assert.rejects(ship([award], await quote(6000)), /cofre/, 'a card is in one shipment at a time');
  const shipments = await m.vault.participantShipments(bia.id);
  assert.deepEqual([shipments.length, shipments[0].id, shipments[0].cards, shipments[0].city, shipments[0].key], [1, shipment.id, 1, 'São Paulo', undefined]);
  assert.equal((await m.vault.participantShipments(bia.id, true))[0].key, shipKey, 'only the owner gets the key that reopens the payment');
  await assert.rejects(m.vault.cancelVaultShipment(ana.id, shipment.id), /cancelado/, 'nobody cancels the shipment of another account');
  await m.vault.cancelVaultShipment(bia.id, shipment.id);
  assert.equal((await biaCard()).state, 'vault'); assert.equal((await rows(pg, 'SELECT count(*)::int AS n FROM orders'))[0].n, 0);
  assert.equal((await setClient({ payment: { awardIds: [award], paid: false } })).status, 200);
  // Example data: only when asked for (or when there is nothing real), always marked, never saved.
  for (const [handler, pathname] of [[m.home, '/api/staff/home'], [m.overview, '/api/staff/overview'], [m.clients, '/api/staff/clients']]) {
    const example = (await call(handler, 'GET', `${pathname}?sample=1`)).data;
    assert.ok(example.sample === true || example.sample.auctions === true, `${pathname}?sample=1 answers with examples`);
  }
  const exampleClient = (await call(m.client, 'GET', '/api/staff/clients/exemplo', { params: { id: 'exemplo' } })).data;
  assert.equal(exampleClient.sample, true); assert.ok(exampleClient.cards.length > 0 && exampleClient.addresses.length > 0);
  assert.equal((await call(m.clientSave, 'POST', '/api/staff/clients/exemplo', { body: { notes: 'x' }, params: { id: 'exemplo' } })).status, 409, 'nothing is saved on the example client');
  const health = (await call(m.health, 'GET', '/api/staff/health')).data;
  assert.equal(health.bot, null, 'no claim about the bot when the site cannot reach it'); assert.deepEqual(health.failed, { messages: 0, auctions: 0, total: 0 }, 'the failed message was sent on the new attempt');

  // ---------- spreadsheet import ----------
  const { importer } = m;
  const imported = importer.importCards('Nome;Número;Coleção;Idioma;Tipo;Condição;Graduadora;Nota;Valor base;Valor inicial;Incremento\r\n'
    + '"Charizard; ex";223/197;Obsidiana;pt;raw;nm;;;1.200,00;500;50\r\nPikachu;025/165;151;JP;graduada;;PSA;9,5;400;150;\r\n;sem nome;;;;;;;;;\r\nMew;;;XX;;;;;;;\r\nOnix;;;EN;;ruim;;;;;\r\nAbra;;;EN;;;;;dez;;\r\nEevee;;;;;;;;;;\r\n');
  assert.deepEqual(imported.cards.map(c => c.name), ['Charizard; ex', 'Pikachu', 'Eevee']);
  assert.deepEqual(imported.cards[0], { name: 'Charizard; ex', number: '223/197', language: 'PT', kind: 'raw', condition: 'NM', grader: null, grade: null, baseCents: 120000, startCents: 50000, incrementCents: 5000, ownerName: '', commissionBps: null }, 'the "Coleção" column of older spreadsheets is ignored');
  const consigned = importer.importCards('nome;idioma;dono;comissão\nMew;EN;Ricardo;12,5%\nAbra;EN;;\nOnix;EN;Ricardo;150');
  assert.deepEqual(consigned.cards.map(c => [c.name, c.ownerName, c.commissionBps]), [['Mew', 'Ricardo', 1250], ['Abra', '', null]], 'owner and commission of each card come from the spreadsheet');
  assert.match(consigned.problems[0], /Linha 4 \(Onix\): comissão "150" inválida/);
  assert.equal(importer.importCards('nome;graduadora;nota;ebay\nMew;PSA;9;400').cards[0].baseCents, 40000, 'the base value may come in an "eBay" column');
  assert.deepEqual([imported.cards[1].kind, imported.cards[1].grader, imported.cards[1].grade, imported.cards[1].condition, imported.cards[1].incrementCents], ['graded', 'PSA', '9.5', null, 500]);
  assert.equal(imported.problems.length, 4); assert.match(imported.problems[0], /Linha 4: sem nome/); assert.match(imported.problems[1], /Linha 5 \(Mew\): idioma "XX"/);
  assert.equal(importer.importCards('nome,idioma\nBulbasaur,EN').cards[0].language, 'EN', 'comma-separated files work too');
  assert.equal(importer.importCards('qualquer;coisa\n1;2').cards.length, 0);
  assert.deepEqual(importer.importCards(importer.IMPORT_TEMPLATE).problems, [], 'the template offered for download imports cleanly');

  console.log('PASS: regras (notas por graduadora, título, vencedor, fuso de São Paulo), leilão (rascunho, ordem das cartas, programar, voltar ao rascunho, publicação na ordem, encerramento às 23:30, apuração, voto removido e voto atrasado), correções com auditoria, cancelamento, e mensagens (rascunho, envio, enquete de múltipla escolha, agendamento, edição sem duplicar, cancelamento, falha e nova tentativa, modelos), avisos no grupo (30 minutos, voto no arremate, resultado), voto de cliente bloqueado, segundo lance, duplicar, planilha de resultado, clientes (pagamento confirmado e desfeito, cofre, pedido de envio e cancelamento), início da equipe, visão geral, dados de exemplo, alertas e importação de cartas por planilha.');
} finally {
  globalThis.fetch = originalFetch;
  await pg.close();
}
