// Auctions: queueing the publication, closing at the end time and working out who won each card.
// Shared by the site and the bot worker. No `next/*` imports here.
import { randomUUID } from "node:crypto";
import { database, type Client, type Statement } from "./pg";
import { bidOptions, bidValues, cardLabel, cardProblem, cardState, cardTitle, commissionCents, formatMoney, standing, type Bid, type CardData } from "./auction";
import { cardStatements, isVideoUrl, outboxInsert, phoneJid, type ImagePayload, type TextPayload } from "./bot-shared";

import { spParts } from "./time";

/** The "time is running out" notice goes to the group this long before bids close. */
export const REMINDER_MS = 30 * 60_000;
const TEXT_MAX = 3500; // results longer than this are split into several messages

export class AuctionError extends Error { constructor(message: string, public status = 400) { super(message); } }
function db(): Client {
  const client = database();
  if (!client) throw new Error("DATABASE_URL is not configured");
  return client;
}
const marks = (values: unknown[]) => values.map(() => "?").join(",");

export type AuctionRow = {
  id: string; name: string; chat_jid: string | null; starts_at: number | null; ends_at: number | null; status: string;
  spoilers: string; published_at: number | null; finished_at: number | null; cancelled_at: number | null; created_at: number; updated_at: number;
  notify_reminder: number; notify_buyout: number; notify_results: number; payment_days: number;
};
export type CardRow = {
  id: string; auction_id: string; position: number; name: string; number: string | null; language: string;
  kind: string; condition: string | null; grader: string | null; grade: string | null;
  base_cents: number | null; start_cents: number | null; increment_cents: number | null;
  front_url: string | null; back_url: string | null; media_url: string | null; poll_id: string | null; status: string;
  owner_id: string | null; commission_bps: number;
};
export const cardData = (c: CardRow): CardData => ({
  name: c.name, number: c.number, language: c.language, kind: c.kind, condition: c.condition,
  grader: c.grader, grade: c.grade, baseCents: c.base_cents, startCents: c.start_cents, incrementCents: c.increment_cents,
  frontUrl: c.front_url, backUrl: c.back_url, mediaUrl: c.media_url,
});
const auctionOrigin = (id: string) => `auction:${id}`, cardOrigin = (id: string) => `card:${id}`;
async function cardsOf(auctionId: string) {
  return (await db().prepare("SELECT * FROM auction_cards WHERE auction_id=? ORDER BY position, created_at").bind(auctionId).all<CardRow>()).results;
}
/** Outbox origins of everything an auction queues (its spoilers and each card). */
const originsOf = (auctionId: string, cards: { id: string }[]) => [auctionOrigin(auctionId), ...cards.map(c => cardOrigin(c.id))];

/**
 * Schedules a draft: queues the spoilers and every card (photos, then its poll) for starts_at, in
 * order. The draft is claimed first, so a double click cannot queue the auction twice.
 */
export async function scheduleAuction(id: string, now = Date.now()) {
  const auction = await db().prepare("SELECT * FROM auctions WHERE id=?").bind(id).first<AuctionRow>();
  if (!auction) throw new AuctionError("Leilão não encontrado.", 404);
  if (auction.status !== "draft") throw new AuctionError("Só um rascunho pode ser programado.", 409);
  if (!auction.name.trim()) throw new AuctionError("Informe o nome do leilão.");
  if (!auction.chat_jid || !await db().prepare("SELECT 1 AS x FROM bot_groups WHERE jid=?").bind(auction.chat_jid).first()) throw new AuctionError("Escolha um grupo em que o robô esteja.");
  if (!auction.starts_at || !auction.ends_at) throw new AuctionError("Informe a data, o horário de publicação e o horário de encerramento.");
  if (auction.ends_at <= auction.starts_at) throw new AuctionError("O encerramento precisa ser depois da publicação.");
  if (auction.ends_at <= now) throw new AuctionError("O horário de encerramento já passou.");
  const cards = await cardsOf(id);
  if (!cards.length) throw new AuctionError("Adicione pelo menos uma carta.");
  for (const [i, card] of cards.entries()) {
    const problem = cardProblem(cardData(card));
    if (problem) throw new AuctionError(`Carta ${i + 1} (${card.name || "sem nome"}): ${problem}.`);
  }
  const claimed = await db().prepare("UPDATE auctions SET status='scheduled', updated_at=? WHERE id=? AND status='draft' RETURNING id").bind(now, id).first();
  if (!claimed) throw new AuctionError("Este leilão já foi programado.", 409);
  try {
    const sendAfter = Math.max(auction.starts_at, now), statements: Statement[] = [];
    let order = now; // created_at keeps the publication order: spoilers, then each card
    for (const [i, url] of (JSON.parse(auction.spoilers) as string[]).entries()) {
      const payload: ImagePayload = { url, caption: i === 0 ? auction.name : undefined, video: isVideoUrl(url) || undefined };
      statements.push(outboxInsert("image", auction.chat_jid, payload, { sendAfter, createdAt: order++, origin: auctionOrigin(id) }).statement);
    }
    for (const card of cards) {
      const data = cardData(card);
      const queued = cardStatements(auction.chat_jid, {
        caption: [cardLabel(data), cardState(data)].filter(Boolean).join(" · "),
        front: card.front_url!, back: card.back_url ?? undefined,
        media: card.media_url ? { url: card.media_url, video: isVideoUrl(card.media_url) } : undefined,
        pollName: cardTitle(data), pollOptions: bidOptions(card.start_cents!, card.increment_cents!),
      }, { sendAfter, createdAt: order, origin: cardOrigin(card.id) });
      order += queued.outboxIds.length;
      statements.push(...queued.statements, db().prepare("UPDATE auction_cards SET poll_id=?, status='pending', updated_at=? WHERE id=?").bind(queued.pollId, now, card.id));
    }
    const remindAt = auction.ends_at - REMINDER_MS;
    if (auction.notify_reminder && remindAt > sendAfter) {
      const text = `⏰ Faltam 30 minutos para o encerramento de *${auction.name}*. Os lances valem até as ${spParts(auction.ends_at).time}.`;
      statements.push(outboxInsert("text", auction.chat_jid, { text } satisfies TextPayload, { sendAfter: remindAt, createdAt: order++, origin: auctionOrigin(id) }).statement);
    }
    await db().batch(statements);
  } catch (error) {
    await db().prepare("UPDATE auctions SET status='draft' WHERE id=? AND status='scheduled'").bind(id).run();
    throw error;
  }
}

/** Takes a scheduled auction back to draft (to edit it), as long as nothing was published yet. */
export async function unscheduleAuction(id: string, now = Date.now()) {
  const cards = await cardsOf(id), origins = originsOf(id, cards);
  const started = await db().prepare(`SELECT 1 AS x FROM bot_outbox WHERE origin IN (${marks(origins)}) AND status<>'pending' LIMIT 1`).bind(...origins).first();
  if (started) throw new AuctionError("A publicação já começou; não dá mais para voltar ao rascunho.", 409);
  const pollIds = cards.map(c => c.poll_id).filter((p): p is string => Boolean(p));
  const results = await db().batch([
    db().prepare("UPDATE auctions SET status='draft', updated_at=? WHERE id=? AND status='scheduled'").bind(now, id),
    // Guarded by the status just set, so nothing is removed if the auction was not scheduled anymore.
    db().prepare(`DELETE FROM bot_outbox WHERE origin IN (${marks(origins)}) AND status='pending' AND EXISTS (SELECT 1 FROM auctions WHERE id=? AND status='draft' AND updated_at=?)`).bind(...origins, id, now),
    db().prepare("UPDATE auction_cards SET poll_id=NULL, updated_at=? WHERE auction_id=? AND EXISTS (SELECT 1 FROM auctions WHERE id=? AND status='draft' AND updated_at=?)").bind(now, id, id, now),
    ...(pollIds.length ? [db().prepare(`DELETE FROM polls WHERE id IN (${marks(pollIds)}) AND message_id IS NULL AND NOT EXISTS (SELECT 1 FROM auction_cards WHERE poll_id=polls.id)`).bind(...pollIds)] : []),
  ]);
  if (!results[0].meta.changes) throw new AuctionError("Este leilão não está programado.", 409);
}

/** Cancels an auction that has not finished. What was already published stays in the group. */
export async function cancelAuction(id: string, now = Date.now()) {
  const cards = await cardsOf(id), origins = originsOf(id, cards);
  const results = await db().batch([
    db().prepare("UPDATE auctions SET status='cancelled', cancelled_at=?, updated_at=? WHERE id=? AND status IN ('draft','scheduled','running')").bind(now, now, id),
    db().prepare(`UPDATE bot_outbox SET status='cancelled', error='Leilão cancelado.' WHERE origin IN (${marks(origins)}) AND status='pending' AND EXISTS (SELECT 1 FROM auctions WHERE id=? AND cancelled_at=?)`).bind(...origins, id, now),
    db().prepare("UPDATE auction_cards SET status='cancelled', updated_at=? WHERE auction_id=? AND status IN ('pending','open') AND EXISTS (SELECT 1 FROM auctions WHERE id=? AND cancelled_at=?)").bind(now, id, id, now),
  ]);
  if (!results[0].meta.changes) throw new AuctionError("Este leilão não pode mais ser cancelado.", 409);
}

type EventRow = { id: string; poll_id: string; voter_jid: string; voter_phone: string | null; participant_id: string | null; name: string | null; blocked: boolean; selected: string; voted_at: number };
/** Votes of a blocked participant stay in the history but never win a card. */
const counts = (e: EventRow) => !e.blocked;
/** How a person is named in a group message: mentioned by number when it is known (WhatsApp shows their name). */
function groupName(person: { name: string | null; phone: string | null }, mentions: string[]) {
  if (person.phone) { mentions.push(phoneJid(person.phone)); return `@${person.phone}`; }
  return person.name || "participante com número oculto";
}
type PollRow = { id: string; options: string; sent_at: number | null };
/** A person is their participant profile when there is one, otherwise the WhatsApp id they voted with. */
const personKey = (participantId: string | null, voterJid: string | null) => participantId ?? voterJid ?? "desconhecido";
async function votesOf(pollIds: string[]) {
  if (!pollIds.length) return { polls: new Map<string, PollRow>(), events: [] as EventRow[] };
  const [polls, events] = await Promise.all([
    db().prepare(`SELECT id,options,sent_at FROM polls WHERE id IN (${marks(pollIds)})`).bind(...pollIds).all<PollRow>(),
    db().prepare(`SELECT e.id,e.poll_id,e.voter_jid,e.voter_phone,e.participant_id,pa.name,COALESCE(pa.status='blocked', false) AS blocked,e.selected,e.voted_at
      FROM poll_vote_events e LEFT JOIN participants pa ON pa.id=e.participant_id WHERE e.poll_id IN (${marks(pollIds)})
      ORDER BY e.voted_at, e.received_at, e.id`).bind(...pollIds).all<EventRow>(),
  ]);
  return { polls: new Map(polls.results.map(p => [p.id, p])), events: events.results };
}
const toBid = (e: EventRow): Bid => ({ id: e.id, voterKey: personKey(e.participant_id, e.voter_jid), selected: JSON.parse(e.selected) as string[], votedAt: e.voted_at });

/** Closes one auction whose end time has passed: winners, card results and what was never published. */
async function finishAuction(auction: AuctionRow, now: number) {
  const cards = await cardsOf(auction.id), origins = originsOf(auction.id, cards);
  const { polls, events } = await votesOf(cards.map(c => c.poll_id).filter((p): p is string => Boolean(p)));
  const guard = "EXISTS (SELECT 1 FROM auctions WHERE id=? AND status='running')"; // nothing happens if someone else already closed it
  const statements: Statement[] = [], lines: string[] = [], mentions: string[] = [];
  for (const card of cards) {
    const poll = card.poll_id ? polls.get(card.poll_id) : undefined;
    if (!poll?.sent_at || !["pending", "open"].includes(card.status)) continue;
    const options = JSON.parse(poll.options) as string[];
    const { leader } = standing(options, events.filter(e => e.poll_id === poll.id && counts(e)).map(toBid), auction.ends_at);
    const won = leader ? events.find(e => e.id === leader.bid.id)! : null;
    lines.push(`${lines.length + 1}. ${cardLabel(cardData(card))}: ${won && leader
      ? `${formatMoney(bidValues(card.start_cents ?? 0, card.increment_cents ?? 0)[leader.index])}, ${groupName({ name: won.name, phone: won.voter_phone }, mentions)}` : "sem lances"}`);
    if (won && leader) statements.push(db().prepare(`INSERT INTO auction_awards (id,card_id,auction_id,participant_id,voter_jid,voter_phone,amount_cents,source,vote_event_id,created_at,updated_at)
      SELECT ?,?,?,?,?,?,?::int,'bot',?,?::bigint,?::bigint WHERE ${guard} ON CONFLICT (card_id) DO NOTHING`)
      .bind(randomUUID(), card.id, auction.id, won.participant_id, won.voter_jid, won.voter_phone, bidValues(card.start_cents ?? 0, card.increment_cents ?? 0)[leader.index], won.id, now, now, auction.id));
    statements.push(
      db().prepare(`UPDATE auction_cards SET status=?, updated_at=? WHERE id=? AND status IN ('pending','open') AND ${guard}`).bind(won ? "sold" : "unsold", now, card.id, auction.id),
      db().prepare(`UPDATE polls SET closed_at=? WHERE id=? AND closed_at IS NULL AND ${guard}`).bind(auction.ends_at, poll.id, auction.id),
    );
  }
  if (auction.notify_results && auction.chat_jid && lines.length) {
    // The result goes to the group once: the dedupe key holds even if two processes close the auction.
    const parts: string[] = [`🏁 *${auction.name}* encerrado! Resultado:\n`];
    for (const line of lines) {
      if (parts.at(-1)!.length + line.length + 1 > TEXT_MAX) parts.push("");
      parts[parts.length - 1] += `${parts.at(-1) ? "\n" : ""}${line}`;
    }
    for (const [i, text] of parts.entries()) {
      const named = mentions.filter(jid => text.includes(`@${jid.split("@")[0]}`));
      statements.push(outboxInsert("text", auction.chat_jid, { text, mentions: named.length ? [...new Set(named)] : undefined } satisfies TextPayload,
        { sendAfter: now, createdAt: now + i, origin: `results:${auction.id}`, dedupeKey: `auction:${auction.id}:results:${i}` }).statement);
    }
  }
  statements.push(
    // Cards the bot could not publish in time are not published after the auction closed.
    db().prepare(`UPDATE bot_outbox SET status='cancelled', error='Leilão encerrado antes da publicação.' WHERE origin IN (${marks(origins)}) AND status='pending' AND ${guard}`).bind(...origins, auction.id),
    db().prepare(`UPDATE auction_cards SET status='cancelled', updated_at=? WHERE auction_id=? AND status='pending' AND ${guard}`).bind(now, auction.id, auction.id),
    db().prepare("UPDATE auctions SET status='finished', finished_at=?, updated_at=? WHERE id=? AND status='running'").bind(now, now, auction.id),
  );
  await db().batch(statements);
}

/**
 * Moves auctions along by the clock: scheduled → running at starts_at, cards → open once their poll
 * is in the group, running → finished at ends_at. Safe to call from anywhere, any number of times.
 */
export async function settleAuctions(now = Date.now()) {
  await db().batch([
    db().prepare("UPDATE auctions SET status='running', published_at=COALESCE(published_at, starts_at), updated_at=? WHERE status='scheduled' AND starts_at<=?").bind(now, now),
    db().prepare(`UPDATE auction_cards SET status='open', updated_at=? WHERE status='pending'
      AND poll_id IN (SELECT id FROM polls WHERE sent_at IS NOT NULL) AND auction_id IN (SELECT id FROM auctions WHERE status='running')`).bind(now),
  ]);
  const due = (await db().prepare("SELECT * FROM auctions WHERE status='running' AND ends_at<=?").bind(now).all<AuctionRow>()).results;
  for (const auction of due) await finishAuction(auction, now);
}
/** When the next auction starts or ends (for the worker to wake up); null = nothing ahead. */
export async function nextAuctionEventAt() {
  const row = await db().prepare("SELECT MIN(CASE WHEN status='scheduled' THEN starts_at ELSE ends_at END) AS due FROM auctions WHERE status IN ('scheduled','running')").first<{ due: number | null }>();
  return row?.due == null ? null : Number(row.due);
}

/**
 * Tells the group when someone votes on the closing (5th) option of a card. Called by the worker
 * after each recorded vote; says it once per card. Returns true when a message was queued.
 */
export async function announceBuyout(pollMessageId: string, now = Date.now()) {
  const card = await db().prepare(`SELECT c.id, c.name, c.number, c.start_cents, c.increment_cents, p.id AS poll_id, p.options, a.chat_jid, a.ends_at
    FROM polls p JOIN auction_cards c ON c.poll_id=p.id JOIN auctions a ON a.id=c.auction_id
    WHERE p.message_id=? AND a.status IN ('scheduled','running') AND a.notify_buyout=1 AND a.starts_at<=? AND a.ends_at>?`)
    .bind(pollMessageId, now, now).first<{ id: string; name: string; number: string | null; start_cents: number; increment_cents: number; poll_id: string; options: string; chat_jid: string; ends_at: number }>();
  if (!card) return false;
  const options = JSON.parse(card.options) as string[], { events } = await votesOf([card.poll_id]);
  const { leader } = standing(options, events.filter(counts).map(toBid), card.ends_at);
  if (!leader || leader.index !== options.length - 1) return false;
  const vote = events.find(e => e.id === leader.bid.id)!, mentions: string[] = [];
  const text = `🔨 *${cardLabel(card)}*: ${groupName({ name: vote.name, phone: vote.voter_phone }, mentions)} votou no arremate (${formatMoney(bidValues(card.start_cents, card.increment_cents)[leader.index])}).`;
  const queued = await outboxInsert("text", card.chat_jid, { text, mentions: mentions.length ? mentions : undefined } satisfies TextPayload,
    { sendAfter: now, origin: cardOrigin(card.id), dedupeKey: `card:${card.id}:buyout` }).statement.run();
  return queued.meta.changes > 0;
}

/** Copies an auction (general data, spoilers and cards) into a new draft without dates. Returns the new id. */
export async function duplicateAuction(id: string, adminId: string, now = Date.now()) {
  const copy = randomUUID();
  const results = await db().batch([
    db().prepare(`INSERT INTO auctions (id,name,chat_jid,status,spoilers,notify_reminder,notify_buyout,notify_results,payment_days,created_by,created_at,updated_at)
      SELECT ?, left('Cópia de ' || name, 120), chat_jid, 'draft', spoilers, notify_reminder, notify_buyout, notify_results, payment_days, ?, ?::bigint, ?::bigint FROM auctions WHERE id=?`).bind(copy, adminId, now, now, id),
    db().prepare(`INSERT INTO auction_cards (id,auction_id,position,name,number,language,kind,condition,grader,grade,base_cents,start_cents,increment_cents,front_url,back_url,media_url,owner_id,commission_bps,status,created_at,updated_at)
      SELECT gen_random_uuid()::text, ?, position, name, number, language, kind, condition, grader, grade, base_cents, start_cents, increment_cents, front_url, back_url, media_url, owner_id, commission_bps, 'pending', ?::bigint, ?::bigint
      FROM auction_cards WHERE auction_id=?`).bind(copy, now, now, id),
  ]);
  if (!results[0].meta.changes) throw new AuctionError("Leilão não encontrado.", 404);
  return copy;
}

// ---------- reading ----------
export type Person = { key: string; participantId: string | null; name: string | null; phone: string | null };
type AwardRow = { id: string; card_id: string; participant_id: string | null; voter_jid: string | null; voter_phone: string | null; amount_cents: number; source: string; name: string | null; phone: string | null };

/** Everything the auction page shows: cards with their votes, results, awards by buyer and the audit trail. */
export async function auctionDetail(id: string) {
  const auction = await db().prepare("SELECT a.*, g.subject FROM auctions a LEFT JOIN bot_groups g ON g.jid=a.chat_jid WHERE a.id=?").bind(id).first<AuctionRow & { subject: string | null }>();
  if (!auction) return null;
  const cards = await cardsOf(id);
  const [{ polls, events }, awards, audit, ownerRows] = await Promise.all([
    votesOf(cards.map(c => c.poll_id).filter((p): p is string => Boolean(p))),
    db().prepare(`SELECT w.id,w.card_id,w.participant_id,w.voter_jid,w.voter_phone,w.amount_cents,w.source,pa.name,pa.phone
      FROM auction_awards w LEFT JOIN participants pa ON pa.id=w.participant_id WHERE w.auction_id=?`).bind(id).all<AwardRow>(),
    db().prepare("SELECT id,admin_email,entity_id,action,before,after,reason,created_at FROM audit_log WHERE auction_id=? ORDER BY created_at DESC LIMIT 200").bind(id).all<{ id: string; admin_email: string; entity_id: string; action: string; before: string | null; after: string | null; reason: string; created_at: number }>(),
    db().prepare("SELECT id,name FROM card_owners WHERE id IN (SELECT owner_id FROM auction_cards WHERE auction_id=?)").bind(id).all<{ id: string; name: string }>(),
  ]);
  const ownerNames = new Map(ownerRows.results.map(o => [o.id, o.name]));
  const live = auction.status === "running";
  const people = new Map<string, Person>(), voters = new Set<string>();
  const person = (participantId: string | null, voterJid: string | null, name: string | null, phone: string | null) => {
    const key = personKey(participantId, voterJid);
    const known = people.get(key) ?? { key, participantId, name, phone };
    people.set(key, { ...known, name: known.name ?? name, phone: known.phone ?? phone });
    return people.get(key)!;
  };
  const cardViews = cards.map(card => {
    const data = cardData(card), poll = card.poll_id ? polls.get(card.poll_id) : undefined;
    const options = poll ? JSON.parse(poll.options) as string[] : card.start_cents && card.increment_cents ? bidOptions(card.start_cents, card.increment_cents) : [];
    const own = poll ? events.filter(e => e.poll_id === poll.id) : [];
    for (const e of own) person(e.participant_id, e.voter_jid, e.name, e.voter_phone);
    const valid = own.filter(counts).map(toBid);
    const current = standing(options, valid, auction.ends_at);
    current.voters.forEach(v => voters.add(v));
    const award = awards.results.find(a => a.card_id === card.id);
    const leading = live && !award && current.leader ? own.find(e => e.id === current.leader!.bid.id)! : null;
    const winner = award ? person(award.participant_id, award.voter_jid, award.name, award.phone ?? award.voter_phone)
      : leading ? person(leading.participant_id, leading.voter_jid, leading.name, leading.voter_phone) : null;
    /** Best vote in force from someone other than the current buyer: who gets the card if the buyer gives up. */
    const runnerUp = () => {
      if (!award || !winner) return null;
      const next = standing(options, valid.filter(b => b.voterKey !== winner.key), auction.ends_at).leader;
      const vote = next && own.find(e => e.id === next.bid.id);
      if (!next || !vote?.participant_id) return null; // a correction needs a participant profile to point to
      return { person: person(vote.participant_id, vote.voter_jid, vote.name, vote.voter_phone), amount_cents: bidValues(card.start_cents ?? 0, card.increment_cents ?? 0)[next.index] };
    };
    return {
      ...card, owner_name: card.owner_id ? ownerNames.get(card.owner_id) ?? null : null, state: cardState(data), label: cardLabel(data), title: cardProblem(data) ? null : cardTitle(data), options,
      published: Boolean(poll?.sent_at), bids: current.bids, runner_up: runnerUp(),
      final_cents: award ? award.amount_cents : leading ? bidValues(card.start_cents ?? 0, card.increment_cents ?? 0)[current.leader!.index] : null,
      winner, provisional: Boolean(leading), source: award?.source ?? null,
      events: own.map(e => ({ id: e.id, who: person(e.participant_id, e.voter_jid, e.name, e.voter_phone).key, selected: JSON.parse(e.selected) as string[], voted_at: e.voted_at, late: auction.ends_at !== null && e.voted_at > auction.ends_at, blocked: e.blocked })),
    };
  });
  const won = cardViews.filter(c => c.winner && c.final_cents !== null);
  const buyers = [...new Set(won.map(c => c.winner!.key))].map(key => {
    const mine = won.filter(c => c.winner!.key === key);
    return { ...people.get(key)!, cards: mine.map(c => ({ card_id: c.id, label: c.label, name: c.name, number: c.number, state: c.state, amount_cents: c.final_cents!, provisional: c.provisional })), count: mine.length, total_cents: mine.reduce((sum, c) => sum + c.final_cents!, 0) };
  });
  const published = cardViews.filter(c => c.published).length, total = won.reduce((sum, c) => sum + c.final_cents!, 0);
  // What each owner sold here, what the store keeps (each card's own commission) and what goes back to the owner.
  const ownerSplit = [...new Set(cardViews.map(c => c.owner_id))].map(ownerId => {
    const mine = cardViews.filter(c => c.owner_id === ownerId), sold = mine.filter(c => c.winner && c.final_cents !== null);
    const gross = sold.reduce((sum, c) => sum + c.final_cents!, 0), commission = sold.reduce((sum, c) => sum + commissionCents(c.final_cents!, c.commission_bps), 0);
    return { id: ownerId, name: ownerId ? ownerNames.get(ownerId) ?? null : null, cards: mine.length, sold: sold.length, total_cents: gross, commission_cents: commission, payout_cents: gross - commission };
  }).sort((a, b) => Number(a.id === null) - Number(b.id === null) || b.total_cents - a.total_cents);
  return {
    auction: { ...auction, spoilers: JSON.parse(auction.spoilers) as string[] },
    cards: cardViews, people: [...people.values()],
    summary: {
      provisional: live, total_cents: total, published, sold: won.length,
      unsold: cardViews.filter(c => c.published && !c.winner && c.status !== "cancelled").length,
      sold_percent: published ? Math.round(won.length / published * 1000) / 10 : 0,
      average_cents: won.length ? Math.round(total / won.length) : 0, participants: voters.size, buyers: buyers.length,
    },
    buyers: [...buyers].sort((a, b) => b.total_cents - a.total_cents || b.count - a.count), owner_split: ownerSplit,
    audit: audit.results.map(a => ({ ...a, before: a.before ? JSON.parse(a.before) : null, after: a.after ? JSON.parse(a.after) : null })),
  };
}

// ---------- staff corrections (always audited) ----------
type Admin = { id: string; email: string };
type Snapshot = { buyer: string | null; participant_id: string | null; amount_cents: number | null; status: string };
async function snapshot(cardId: string): Promise<Snapshot & { auction_id: string; auction_status: string; award_id: string | null; order_id: string | null } | null> {
  return db().prepare(`SELECT c.status, c.auction_id, a.status AS auction_status, w.id AS award_id, w.participant_id, w.amount_cents, w.order_id,
      COALESCE(pa.name, '+' || COALESCE(pa.phone, w.voter_phone), w.voter_jid) AS buyer
    FROM auction_cards c JOIN auctions a ON a.id=c.auction_id LEFT JOIN auction_awards w ON w.card_id=c.id LEFT JOIN participants pa ON pa.id=w.participant_id
    WHERE c.id=?`).bind(cardId).first();
}
const pick = (s: Snapshot): Snapshot => ({ buyer: s.buyer, participant_id: s.participant_id, amount_cents: s.amount_cents, status: s.status });
function auditInsert(admin: Admin, auctionId: string, cardId: string, action: string, before: Snapshot, after: Snapshot, reason: string, now: number) {
  return db().prepare("INSERT INTO audit_log (id,admin_id,admin_email,auction_id,entity,entity_id,action,before,after,reason,created_at) VALUES (?,?,?,?,'card',?,?,?,?,?,?)")
    .bind(randomUUID(), admin.id, admin.email, auctionId, cardId, action, JSON.stringify(before), JSON.stringify(after), reason, now);
}
async function correctable(auctionId: string, cardId: string) {
  const before = await snapshot(cardId);
  if (!before || before.auction_id !== auctionId) throw new AuctionError("Carta não encontrada.", 404);
  if (before.auction_status !== "finished") throw new AuctionError("Os arremates só podem ser corrigidos depois que o leilão termina.", 409);
  // Once the buyer asked for the shipment the card belongs to that order; a correction would detach it silently.
  if (before.order_id) throw new AuctionError("Esta carta já está em um pedido de envio do comprador e não pode mais ser corrigida aqui.", 409);
  return before;
}

/**
 * Registers an award by hand, or changes its buyer and/or amount. Omitting participantId keeps the
 * current buyer (amount correction only).
 */
export async function setAward(admin: Admin, auctionId: string, input: { cardId: string; participantId?: string; amountCents: number; reason: string }, now = Date.now()) {
  const before = await correctable(auctionId, input.cardId);
  const buyer = input.participantId ? await db().prepare("SELECT id, COALESCE(name, '+' || phone) AS label, phone FROM participants WHERE id=?").bind(input.participantId).first<{ id: string; label: string | null; phone: string | null }>() : null;
  if (input.participantId && !buyer) throw new AuctionError("Participante não encontrado.", 404);
  if (!before.award_id && !buyer) throw new AuctionError("Escolha quem arrematou a carta.");
  const after: Snapshot = { buyer: buyer ? buyer.label : before.buyer, participant_id: buyer ? buyer.id : before.participant_id, amount_cents: input.amountCents, status: "sold" };
  const action = !before.award_id ? "manual_award" : buyer && buyer.id !== before.participant_id ? (input.amountCents !== before.amount_cents ? "change_award" : "change_winner") : "change_amount";
  if (before.award_id && after.participant_id === before.participant_id && after.amount_cents === before.amount_cents) throw new AuctionError("Nada foi alterado.");
  await db().batch([
    before.award_id
      ? (buyer
        // A different buyer has not paid: the payment confirmed for the previous one does not carry over.
        ? db().prepare(`UPDATE auction_awards SET paid_at=CASE WHEN participant_id IS NOT DISTINCT FROM ? THEN paid_at END, paid_by=CASE WHEN participant_id IS NOT DISTINCT FROM ? THEN paid_by END,
            participant_id=?, voter_jid=NULL, voter_phone=?, amount_cents=?, source='staff', updated_at=? WHERE id=?`).bind(buyer.id, buyer.id, buyer.id, buyer.phone, input.amountCents, now, before.award_id)
        : db().prepare("UPDATE auction_awards SET amount_cents=?, source='staff', updated_at=? WHERE id=?").bind(input.amountCents, now, before.award_id))
      : db().prepare("INSERT INTO auction_awards (id,card_id,auction_id,participant_id,voter_phone,amount_cents,source,created_at,updated_at) VALUES (?,?,?,?,?,?,'staff',?,?)")
        .bind(randomUUID(), input.cardId, auctionId, buyer!.id, buyer!.phone, input.amountCents, now, now),
    db().prepare("UPDATE auction_cards SET status='sold', updated_at=? WHERE id=?").bind(now, input.cardId),
    auditInsert(admin, auctionId, input.cardId, action, pick(before), after, input.reason, now),
  ]);
}
/** Removes the award (if any) and marks the card as not sold. */
export async function removeAward(admin: Admin, auctionId: string, input: { cardId: string; reason: string }, now = Date.now()) {
  const before = await correctable(auctionId, input.cardId);
  if (!before.award_id && before.status === "unsold") throw new AuctionError("Esta carta já está como não arrematada.");
  await db().batch([
    db().prepare("DELETE FROM auction_awards WHERE card_id=?").bind(input.cardId),
    db().prepare("UPDATE auction_cards SET status='unsold', updated_at=? WHERE id=?").bind(now, input.cardId),
    auditInsert(admin, auctionId, input.cardId, before.award_id ? "remove_award" : "mark_unsold", pick(before), { buyer: null, participant_id: null, amount_cents: null, status: "unsold" }, input.reason, now),
  ]);
}
