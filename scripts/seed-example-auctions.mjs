// Development only: creates three example auctions (draft, running, finished) with fake cards,
// participants and votes, to look at the panel. Nothing is queued for the bot, so nothing is sent
// to WhatsApp. Everything it creates has an id starting with "exemplo-" (or 0e0e…) and is removed with:
//   node --env-file=.env.local scripts/seed-example-auctions.mjs --remove
// Run:  node --env-file=.env.local scripts/seed-example-auctions.mjs
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (use --env-file=.env.local)');
if (process.env.VERCEL_ENV === 'production') throw new Error('Never run the example seed against production.');
const sql = neon(process.env.DATABASE_URL);
const uuid = n => `0e0e0e0e-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AUCTIONS = [uuid(1), uuid(2), uuid(3)];

async function remove() {
  await sql.transaction([
    sql`DELETE FROM audit_log WHERE auction_id = ANY(${AUCTIONS})`,
    sql`DELETE FROM auctions WHERE id = ANY(${AUCTIONS})`, // cards and awards go with it
    sql`DELETE FROM poll_vote_events WHERE poll_id LIKE 'exemplo-%'`,
    sql`DELETE FROM polls WHERE id LIKE 'exemplo-%'`,
    sql`DELETE FROM participants WHERE id LIKE 'exemplo-%'`,
  ]);
}
await remove();
if (process.argv.includes('--remove')) { console.log('Exemplos removidos.'); process.exit(0); }

const money = cents => `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const options = (start, step) => Array.from({ length: 5 }, (_, i) => i === 4 ? `${money(start + i * step)} (arremate)` : money(start + i * step));
const now = Date.now(), HOUR = 3600_000;
const group = (await sql`SELECT jid FROM bot_groups ORDER BY subject LIMIT 1`)[0]?.jid ?? null;
const IMAGE = '/favicon.svg'; // placeholder picture; real cards use photos uploaded in the form

const people = [['ana', 'Ana (exemplo)', '5500000000001'], ['bia', 'Bia (exemplo)', '5500000000002'], ['caio', 'Caio (exemplo)', '5500000000003'], ['duda', 'Duda (exemplo)', '5500000000004']]
  .map(([key, name, phone]) => ({ key, id: `exemplo-${key}`, name, phone, jid: `${phone}@s.whatsapp.net` }));
const by = Object.fromEntries(people.map(p => [p.key, p]));
const queries = people.map(p => sql`INSERT INTO participants (id,name,phone,created_at,updated_at) VALUES (${p.id},${p.name},${p.phone},${now},${now})`);

let cardSeq = 10, voteSeq = 0;
/** One auction with its cards. Each card: [name, number, collection, language, raw condition or [grader, grade], base, start, step, votes]. */
function auction(index, { name, status, startsAt, endsAt, finished, cards }) {
  const id = AUCTIONS[index];
  queries.push(sql`INSERT INTO auctions (id,name,chat_jid,starts_at,ends_at,status,spoilers,published_at,finished_at,created_at,updated_at)
    VALUES (${id},${name},${group},${startsAt},${endsAt},${status},'[]',${status === 'draft' ? null : startsAt},${finished ? endsAt : null},${now},${now})`);
  cards.forEach(([cardName, number, collection, language, state, base, start, step, votes = []], position) => {
    const cardId = uuid(++cardSeq), graded = Array.isArray(state), published = status !== 'draft';
    const pollId = published ? `exemplo-poll-${cardSeq}` : null, opts = start && step ? options(start, step) : [];
    if (pollId) queries.push(sql`INSERT INTO polls (id,chat_jid,name,options,selectable_count,secret,message_id,created_at,sent_at,closed_at)
      VALUES (${pollId},${group ?? 'exemplo@g.us'},${`${language} · ${cardName} ${number}`},${JSON.stringify(opts)},1,'exemplo',${`EXEMPLO${cardSeq}`},${startsAt},${startsAt},${finished ? endsAt : null})`);
    // Votes: [person, option index or null (vote removed), minutes after the start].
    const events = votes.map(([who, option, minutes]) => ({ id: `exemplo-vote-${++voteSeq}`, person: by[who], option, at: startsAt + minutes * 60_000 }));
    for (const e of events) queries.push(sql`INSERT INTO poll_vote_events (id,poll_id,vote_message_id,voter_jid,voter_phone,participant_id,selected,voted_at,received_at)
      VALUES (${e.id},${pollId},${e.id},${e.person.jid},${e.person.phone},${e.person.id},${JSON.stringify(e.option === null ? [] : [opts[e.option]])},${e.at},${e.at})`);
    // Winner by the auction rule: latest vote of each person, highest option, earliest vote on a tie.
    const inForce = new Map();
    for (const e of events) { inForce.delete(e.person.id); if (e.option !== null) inForce.set(e.person.id, e); }
    const winner = [...inForce.values()].sort((a, b) => b.option - a.option || a.at - b.at)[0];
    const cardStatus = !published ? 'pending' : !finished ? 'open' : winner ? 'sold' : 'unsold';
    queries.push(sql`INSERT INTO auction_cards (id,auction_id,position,name,number,collection,language,kind,condition,grader,grade,base_cents,start_cents,increment_cents,front_url,back_url,poll_id,status,created_at,updated_at)
      VALUES (${cardId},${id},${position},${cardName},${number},${collection},${language},${graded ? 'graded' : 'raw'},${graded ? null : state},${graded ? state[0] : null},${graded ? state[1] : null},
        ${base},${start},${step},${published ? IMAGE : null},${published ? IMAGE : null},${pollId},${cardStatus},${now},${now})`);
    if (finished && winner) queries.push(sql`INSERT INTO auction_awards (id,card_id,auction_id,participant_id,voter_jid,voter_phone,amount_cents,source,vote_event_id,created_at,updated_at)
      VALUES (${uuid(100 + cardSeq)},${cardId},${id},${winner.person.id},${winner.person.jid},${winner.person.phone},${start + winner.option * step},'bot',${winner.id},${endsAt},${endsAt})`);
  });
}

auction(0, { name: 'Exemplo 1 · Rascunho de sábado', status: 'draft', startsAt: now + 48 * HOUR, endsAt: now + 51 * HOUR, cards: [
  ['Charizard ex', '223/197', 'Obsidiana em Chamas', 'PT', 'NM', 120000, 50000, 5000],
  ['Pikachu', '025/165', '151', 'JP', ['PSA', '9'], 40000, 15000, 1000],
  ['Carta incompleta', '', '', 'EN', 'NM', null, null, null],
] });
auction(1, { name: 'Exemplo 2 · Em andamento', status: 'running', startsAt: now - 2 * HOUR, endsAt: now + 6 * HOUR, cards: [
  ['Mewtwo VSTAR', '031/078', 'Pokémon GO', 'PT', 'NM', 9000, 3000, 200, [['ana', 0, 5], ['bia', 1, 9], ['caio', 1, 12], ['ana', 2, 20]]],
  ['Umbreon VMAX', '215/203', 'Céus em Evolução', 'EN', ['BGS', '9.5'], 600000, 250000, 5000, [['duda', 0, 15], ['bia', 4, 40]]],
  ['Eevee', '133/165', '151', 'PT', 'SP', 1500, 500, 100, []],
] });
auction(2, { name: 'Exemplo 3 · Finalizado', status: 'finished', finished: true, startsAt: now - 30 * HOUR, endsAt: now - 26 * HOUR, cards: [
  ['Lugia V', '186/195', 'Tempestade Prateada', 'EN', ['PSA', '10'], 250000, 100000, 5000, [['ana', 1, 3], ['caio', 2, 10], ['ana', 3, 25], ['duda', 3, 31], ['bia', 4, 300]]],
  ['Gengar VMAX', '271/264', 'Golpe Fusão', 'PT', 'NM', 180000, 80000, 2000, [['bia', 0, 4], ['caio', 4, 18], ['duda', 4, 22]]],
  ['Rayquaza VMAX', '218/203', 'Céus em Evolução', 'JP', ['CGC', '9.5'], 300000, 120000, 5000, [['duda', 2, 8], ['ana', 2, 14], ['duda', null, 60]]],
  ['Snorlax', '143/165', '151', 'PT', 'MP', 2000, 800, 100, [['caio', 0, 6]]],
  ['Magikarp', '129/165', '151', 'PT', 'HP', 1000, 500, 100, []],
] });

await sql.transaction(queries);
console.log(`3 leilões de exemplo criados${group ? '' : ' (sem grupo: o robô ainda não está em nenhum)'}. Abra /equipe/leiloes.`);
