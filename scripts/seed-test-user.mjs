// Fills the test account (user@test.com by default) with made-up data, so every page can be judged
// with real rows: three finished auctions, other bidders, three owners of cards (with commission), and
// for the test account cards waiting for payment, in the vault, in a shipment and already shipped. Unlike seed-example-auctions.mjs this one
// may run against production: the account is a test one, to be deleted later.
//
// Safe by construction: the auctions have no group and no automatic notices, nothing is queued for
// the bot (nothing reaches WhatsApp), and no shipment job is left waiting for a label (nothing is
// bought at SuperFrete). Everything created has an id starting with 7e57da7a- / PC-7E57DA7A- / teste-.
//
// Run:     node --env-file=.env.local scripts/seed-test-user.mjs [--email user@test.com]
// Remove:  node --env-file=.env.local scripts/seed-test-user.mjs --remove
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set (use --env-file=.env.local)');
const sql = neon(process.env.DATABASE_URL);
const arg = name => { const at = process.argv.indexOf(name); return at > 0 ? process.argv[at + 1] : undefined; };
const email = (arg('--email') ?? 'user@test.com').toLowerCase();
const uuid = n => `7e57da7a-0000-4000-8000-${String(n).padStart(12, '0')}`;
const orderId = n => `PC-${uuid(n).toUpperCase()}`;
const AUCTIONS = [uuid(1), uuid(2), uuid(3)], ORDERS = [orderId(1), orderId(2)];

async function remove() {
  await sql.transaction([
    sql`DELETE FROM shipment_jobs WHERE order_id = ANY(${ORDERS})`,
    sql`DELETE FROM order_payments WHERE order_id = ANY(${ORDERS})`,
    sql`DELETE FROM audit_log WHERE auction_id = ANY(${AUCTIONS})`,
    sql`DELETE FROM auctions WHERE id = ANY(${AUCTIONS})`, // cards and awards go with it
    sql`UPDATE auction_cards SET owner_id=NULL WHERE owner_id LIKE '7e57da7a-%'`, // a real card someone gave to a test owner
    sql`DELETE FROM card_owners WHERE id LIKE '7e57da7a-%'`,
    sql`DELETE FROM orders WHERE id = ANY(${ORDERS})`,
    sql`DELETE FROM poll_vote_events WHERE poll_id LIKE 'teste-%'`,
    sql`DELETE FROM polls WHERE id LIKE 'teste-%'`,
    sql`DELETE FROM addresses WHERE id LIKE '7e57da7a-%'`,
    sql`DELETE FROM participants WHERE id LIKE 'teste-%'`,
  ]);
}
await remove();
if (process.argv.includes('--remove')) { console.log('Dados de teste removidos.'); process.exit(0); }

const me = (await sql`SELECT id,name,cpf,phone,pending_phone FROM participants WHERE email=${email}`)[0];
if (!me) throw new Error(`Não existe conta com o e-mail ${email} neste banco. Crie a conta no site antes de rodar este script.`);

const now = Date.now(), DAY = 86_400_000, MINUTE = 60_000;
const money = cents => `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const options = (start, step) => Array.from({ length: 5 }, (_, i) => i === 4 ? `${money(start + i * step)} (arremate)` : money(start + i * step));
const image = id => `https://images.pokemontcg.io/${id}_hires.png`;
const queries = [];

// ---- People: the test account ("eu") and seven made-up bidders, in different states ----
const myPhone = me.phone ?? me.pending_phone ?? '5500000000100';
const people = { eu: { id: me.id, phone: myPhone } };
const OTHERS = [
  ['marina', 'Marina Albuquerque (teste)', 'Rio de Janeiro', 'RJ', '22041001', 'Avenida Atlântica', 'Copacabana'],
  ['rafael', 'Rafael Tavares (teste)', 'Belo Horizonte', 'MG', '30130010', 'Avenida Afonso Pena', 'Centro'],
  ['bruno', 'Bruno Nakamura (teste)', 'Curitiba', 'PR', '80010010', 'Rua XV de Novembro', 'Centro'],
  ['camila', 'Camila Duarte (teste)', 'São Paulo', 'SP', '04538132', 'Avenida Brigadeiro Faria Lima', 'Itaim Bibi'],
  ['thiago', 'Thiago Peixoto (teste)', 'Rio de Janeiro', 'RJ', '20040002', 'Avenida Rio Branco', 'Centro'],
  ['leticia', 'Letícia Moraes (teste)', 'Porto Alegre', 'RS', '90010150', 'Rua dos Andradas', 'Centro Histórico'],
  ['paula', 'Paula Rezende (teste)', null],
];
let addressSeq = 10;
OTHERS.forEach(([key, name, city, state, cep, street, district], i) => {
  const id = `teste-${key}`, phone = `55000000001${String(i + 1).padStart(2, '0')}`;
  people[key] = { id, phone };
  queries.push(sql`INSERT INTO participants (id,name,phone,created_at,updated_at) VALUES (${id},${name},${phone},${now - 60 * DAY},${now})`);
  if (city) queries.push(sql`INSERT INTO addresses (id,participant_id,label,recipient,cep,street,number,complement,district,city,state,is_default,created_at,updated_at)
    VALUES (${uuid(++addressSeq)},${id},'Casa',${name},${cep},${street},${String(100 + i * 37)},'',${district},${city},${state},1,${now},${now})`);
});

// ---- The test account itself: name and CPF if missing, and addresses if it has none ----
const profile = { name: me.name ?? 'Cliente de Teste', cpf: me.cpf ?? '11144477735' }; // a CPF that only passes the check digits
queries.push(sql`UPDATE participants SET name=${profile.name}, cpf=${profile.cpf}, updated_at=${now} WHERE id=${me.id}`);
const SAMPLE_ADDRESS = { recipient: profile.name, cep: '01310100', street: 'Avenida Paulista', number: '1000', complement: 'Apto 42', district: 'Bela Vista', city: 'São Paulo', state: 'SP' };
const saved = (await sql`SELECT recipient,cep,street,number,complement,district,city,state FROM addresses WHERE participant_id=${me.id} ORDER BY is_default DESC, created_at LIMIT 1`)[0];
const myAddress = saved ?? SAMPLE_ADDRESS; // the shipments below go to the address the account already has
if (!saved) {
  queries.push(sql`INSERT INTO addresses (id,participant_id,label,recipient,cep,street,number,complement,district,city,state,is_default,created_at,updated_at)
    VALUES (${uuid(1)},${me.id},'Casa',${myAddress.recipient},${myAddress.cep},${myAddress.street},${myAddress.number},${myAddress.complement},${myAddress.district},${myAddress.city},${myAddress.state},1,${now},${now})`);
  queries.push(sql`INSERT INTO addresses (id,participant_id,label,recipient,cep,street,number,complement,district,city,state,is_default,created_at,updated_at)
    VALUES (${uuid(2)},${me.id},'Trabalho',${myAddress.recipient},'04538132','Avenida Brigadeiro Faria Lima','3477','Conjunto 81','Itaim Bibi','São Paulo','SP',0,${now},${now})`);
}

// ---- Two shipments of the test account: one already sent, one with the freight paid and no label yet ----
const customer = JSON.stringify({ name: myAddress.recipient, cpf: profile.cpf, phone: myPhone.replace(/^55/, ''), ...Object.fromEntries(Object.entries(myAddress).filter(([key]) => key !== 'recipient')) });
const order = (n, service, total, days) => queries.push(sql`INSERT INTO orders (id,idempotency_key,fingerprint,customer,mode,service,total_cents,status,created_at,paid_at,paid_by,participant_id)
  VALUES (${orderId(n)},${uuid(900 + n)},'teste',${customer},'shipping',${service},${total},'pago_pronto_envio',${now - days * DAY},${now - days * DAY},'dados de teste',${me.id})`);
order(1, 'PAC', 3270, 12); order(2, 'SEDEX', 4890, 2);
// Only the sent one has a job, already "issued": a job waiting for a label could be turned into a real purchase.
queries.push(sql`INSERT INTO shipment_jobs (order_id,request_json,max_cents,status,superfrete_id,tracking,print_url,updated_at)
  VALUES (${orderId(1)},'{}',3270,'issued','TESTE-0001','AA123456789BR','/favicon.svg',${now - 11 * DAY})`);

// ---- Owners of the cards: the store itself and two people who leave cards on consignment ----
// [id, name, usual commission of the store in basis points]. In each auction the cards go to the owners in turn,
// one in four stays with no owner informed, and one card of the first consigner has a commission of its own.
const OWNERS = [[uuid(801), 'Pokéttox (teste)', 0], [uuid(802), 'Ricardo Azevedo (teste)', 1200], [uuid(803), 'Helena Duarte (teste)', 1500]];
for (const [id, name, bps] of OWNERS) queries.push(sql`INSERT INTO card_owners (id,name,commission_bps,created_at) VALUES (${id},${name},${bps},${now - 60 * DAY})`);
const ownerOf = position => { const owner = OWNERS[position % 4]; return owner ? { id: owner[0], bps: position === 1 ? 1000 : owner[2] } : { id: null, bps: 0 }; };

// ---- Auctions ----
// Each card: [name, number, language, raw condition or [grader, grade], image, base, start, step, votes, payment].
// Votes: [person, option index, minutes after the start]. Payment of the winner: null = not paid yet,
// a number = paid that many days after the end, 'ship1' / 'ship2' = paid and in that shipment.
let cardSeq = 100, voteSeq = 0;
function auction(index, name, endedDaysAgo, cover, cards) {
  // From 20:00 to 23:30 in São Paulo (UTC-3), that many days ago.
  const today = new Date(now - 3 * 60 * MINUTE), endsAt = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - endedDaysAgo, 26, 30);
  const id = AUCTIONS[index], startsAt = endsAt - 210 * MINUTE;
  queries.push(sql`INSERT INTO auctions (id,name,chat_jid,starts_at,ends_at,status,spoilers,notify_reminder,notify_buyout,notify_results,published_at,finished_at,created_at,updated_at)
    VALUES (${id},${name},NULL,${startsAt},${endsAt},'finished',${JSON.stringify([image(cover)])},0,0,0,${startsAt},${endsAt},${startsAt - 3 * DAY},${endsAt})`);
  cards.forEach(([cardName, number, language, state, picture, base, start, step, votes, payment], position) => {
    const cardId = uuid(++cardSeq), graded = Array.isArray(state), pollId = `teste-poll-${cardSeq}`, opts = options(start, step);
    queries.push(sql`INSERT INTO polls (id,chat_jid,name,options,selectable_count,secret,message_id,created_at,sent_at,closed_at)
      VALUES (${pollId},'teste@g.us',${`${language} · ${cardName} ${number}`},${JSON.stringify(opts)},1,'teste',${`TESTE${cardSeq}`},${startsAt},${startsAt},${endsAt})`);
    const events = votes.map(([who, option, minutes]) => ({ id: `teste-vote-${++voteSeq}`, person: people[who], option, at: startsAt + minutes * MINUTE }));
    for (const e of events) queries.push(sql`INSERT INTO poll_vote_events (id,poll_id,vote_message_id,voter_jid,voter_phone,participant_id,selected,voted_at,received_at)
      VALUES (${e.id},${pollId},${e.id},${`${e.person.phone}@s.whatsapp.net`},${e.person.phone},${e.person.id},${JSON.stringify([opts[e.option]])},${e.at},${e.at})`);
    // Winner by the auction rule: latest vote of each person, highest option, earliest vote on a tie.
    const inForce = new Map();
    for (const e of events) { inForce.delete(e.person.id); inForce.set(e.person.id, e); }
    const winner = [...inForce.values()].sort((a, b) => b.option - a.option || a.at - b.at)[0];
    const owner = ownerOf(position);
    queries.push(sql`INSERT INTO auction_cards (id,auction_id,position,name,number,language,kind,condition,grader,grade,base_cents,start_cents,increment_cents,front_url,back_url,poll_id,owner_id,commission_bps,status,created_at,updated_at)
      VALUES (${cardId},${id},${position},${cardName},${number},${language},${graded ? 'graded' : 'raw'},${graded ? null : state},${graded ? state[0] : null},${graded ? state[1] : null},
        ${base},${start},${step},${image(picture)},${image(picture)},${pollId},${owner.id},${owner.bps},${winner ? 'sold' : 'unsold'},${startsAt},${endsAt})`);
    if (!winner) return;
    const shipment = typeof payment === 'string' ? orderId(Number(payment.slice(4))) : null;
    const paidAt = payment === null ? null : endsAt + (shipment ? 1 : payment) * DAY;
    queries.push(sql`INSERT INTO auction_awards (id,card_id,auction_id,participant_id,voter_jid,voter_phone,amount_cents,source,vote_event_id,paid_at,paid_by,order_id,created_at,updated_at)
      VALUES (${uuid(1000 + cardSeq)},${cardId},${id},${winner.person.id},${`${winner.person.phone}@s.whatsapp.net`},${winner.person.phone},${start + winner.option * step},'bot',${winner.id},
        ${paidAt},${paidAt ? 'dados de teste' : null},${shipment},${endsAt},${endsAt})`);
  });
}

auction(0, 'Leilão #12 · Graduadas PSA e CGC', 3, 'swsh7/215', [
  ['Umbreon VMAX', '215/203', 'EN', ['PSA', '9'], 'swsh7/215', 450000, 300000, 45000, [['marina', 0, 4], ['bruno', 1, 9], ['rafael', 2, 31], ['marina', 3, 58], ['eu', 4, 96], ['bruno', 3, 120]], null],
  ['Giratina V', '186/196', 'EN', ['CGC', '9.5'], 'swsh11/186', 220000, 150000, 20000, [['camila', 0, 6], ['thiago', 1, 22], ['eu', 3, 47], ['camila', 2, 80], ['eu', 4, 141]], null],
  ['Gengar VMAX', '271/264', 'EN', ['PSA', '10'], 'swsh8/271', 180000, 115000, 20000, [['eu', 0, 5], ['leticia', 1, 13], ['marina', 3, 40], ['eu', 2, 44], ['marina', 4, 150]], 1],
  ['Lugia V', '186/195', 'EN', ['PSA', '10'], 'swsh12/186', 250000, 160000, 20000, [['rafael', 0, 8], ['paula', 1, 30], ['rafael', 3, 95]], null],
  ['Rayquaza VMAX', '218/203', 'JP', ['CGC', '9.5'], 'swsh7/218', 300000, 200000, 25000, [['bruno', 1, 12], ['thiago', 1, 19], ['bruno', 2, 75]], null],
  ['Pikachu', '173/165', 'PT', ['PSA', '9'], 'sv3pt5/173', 60000, 30000, 5000, [], null],
]);
auction(1, 'Leilão #11 · Escarlate e Violeta', 10, 'sv3pt5/199', [
  ['Charizard ex', '199/165', 'EN', 'NM', 'sv3pt5/199', 62000, 40000, 5500, [['thiago', 0, 3], ['camila', 1, 10], ['leticia', 2, 26], ['thiago', 3, 51], ['eu', 4, 77], ['camila', 3, 90]], 1],
  ['Blastoise ex', '200/165', 'PT', 'NM', 'sv3pt5/200', 30000, 19000, 3000, [['paula', 0, 7], ['eu', 2, 15], ['paula', 3, 60], ['eu', 4, 128]], 1],
  ['Gardevoir ex', '245/198', 'EN', 'NM', 'sv1/245', 25000, 14000, 3000, [['leticia', 0, 9], ['eu', 4, 33]], null],
  ['Mew ex', '205/165', 'EN', 'NM', 'sv3pt5/205', 20000, 11000, 2000, [['bruno', 1, 14], ['marina', 2, 36], ['eu', 4, 99]], 'ship2'],
  ['Mewtwo', '150/165', 'JP', 'NM', 'sv3pt5/150', 13000, 8000, 1500, [['rafael', 0, 20], ['eu', 4, 64]], 'ship2'],
  ['Venusaur ex', '198/165', 'EN', 'NM', 'sv3pt5/198', 34000, 20000, 3500, [['camila', 1, 11], ['thiago', 2, 42], ['camila', 3, 110]], null],
  ['Alakazam ex', '201/165', 'EN', 'SP', 'sv3pt5/201', 22000, 12000, 2500, [['thiago', 2, 18], ['bruno', 1, 25]], 9],
  ['Zapdos ex', '202/165', 'JP', 'NM', 'sv3pt5/202', 28000, 16000, 3000, [['leticia', 1, 16], ['marina', 0, 29], ['leticia', 3, 88]], 2],
]);
auction(2, 'Leilão #10 · Clássicas da era WOTC', 17, 'base1/4', [
  ['Charizard', '4/102', 'EN', ['PSA', '7'], 'base1/4', 350000, 220000, 30000, [['bruno', 0, 2], ['marina', 1, 6], ['rafael', 2, 28], ['bruno', 3, 70], ['marina', 4, 133], ['thiago', 2, 140]], 1],
  ['Blastoise', '2/102', 'EN', 'SP', 'base1/2', 90000, 55000, 9000, [['paula', 0, 10], ['camila', 2, 35], ['eu', 4, 61]], 'ship1'],
  ['Venusaur', '15/102', 'EN', 'SP', 'base1/15', 70000, 42000, 7000, [['leticia', 1, 12], ['eu', 3, 48], ['leticia', 2, 52]], 'ship1'],
  ['Mewtwo', '10/102', 'EN', 'MP', 'base1/10', 38000, 22000, 4000, [['rafael', 0, 17], ['eu', 4, 39]], 'ship1'],
  ['Gyarados', '6/102', 'EN', 'SP', 'base1/6', 26000, 15000, 3000, [['thiago', 1, 21], ['eu', 2, 44], ['thiago', 2, 49]], 2],
  ['Alakazam', '1/102', 'EN', 'MP', 'base1/1', 30000, 18000, 3000, [['camila', 0, 23], ['eu', 3, 85]], 2],
  ['Pikachu', '58/102', 'EN', 'NM', 'base1/58', 6000, 3000, 500, [['paula', 2, 30], ['leticia', 1, 34], ['paula', 4, 100]], 1],
  ['Dragonite', '4/62', 'EN', 'SP', 'base3/4', 60000, 36000, 6000, [['paula', 1, 40], ['bruno', 0, 55]], 3],
]);

await sql.transaction(queries);
console.log(`Conta ${email} preenchida em ${new URL(process.env.DATABASE_URL).hostname}: 3 leilões finalizados, 7 clientes fictícios, 3 donos de cartas e 2 envios. Para apagar tudo: --remove.`);
