// Numbers of the staff panel: home, clients and overview. Each function answers with example data
// (lib/sample.ts, marked `sample`) while the store has nothing of its own to show, or when asked to.
// No `next/*` imports here.
import { AppError, db } from "./server";
import { settleAuctions } from "./auction-engine";
import { TIME_ZONE, spParts } from "./time";
import { participantCards, participantShipments, type VaultCard, type VaultShipment } from "./vault";
import type { Address } from "./participant";
import { sampleClient, sampleClients, sampleHome, sampleOverview } from "./sample";

export type Group = { jid: string; subject: string; size: number };
/** One finished auction in numbers. A bid is a vote with a value, cast before the auction closed, by someone who is not blocked. */
export type AuctionResult = {
  id: string; name: string; ends_at: number | null; cards: number; sold: number; total_cents: number; base_cents: number;
  bids: number; participants: number; buyers: number;
};
const AUCTION_RESULTS = `SELECT a.id,a.name,a.ends_at,
    (SELECT count(*) FROM auction_cards c WHERE c.auction_id=a.id AND c.status IN ('sold','unsold')) AS cards,
    (SELECT count(*) FROM auction_awards w WHERE w.auction_id=a.id) AS sold,
    (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w WHERE w.auction_id=a.id) AS total_cents,
    (SELECT COALESCE(sum(c.base_cents),0) FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id WHERE w.auction_id=a.id) AS base_cents,
    (SELECT count(DISTINCT COALESCE(w.participant_id, w.voter_jid)) FROM auction_awards w WHERE w.auction_id=a.id) AS buyers,
    v.bids, v.participants
  FROM auctions a LEFT JOIN LATERAL (SELECT count(e.id) AS bids, count(DISTINCT e.voter_jid) AS participants
    FROM auction_cards c JOIN poll_vote_events e ON e.poll_id=c.poll_id AND e.selected<>'[]' AND e.voted_at<=a.ends_at
      AND NOT EXISTS (SELECT 1 FROM participants pa WHERE pa.id=e.participant_id AND pa.status='blocked') WHERE c.auction_id=a.id) v ON true
  WHERE a.status='finished' ORDER BY a.ends_at DESC`;

// ---------- home ----------
export type GrowthSeries = Group & { points: { day: string; size: number }[] };
export type HomeData = {
  groups: Group[];
  upcoming: { id: string; name: string; status: string; starts_at: number | null; cards: number }[];
  auctions: AuctionResult[];
  totals: { pending_cents: number; pending_cards: number; vault_cards: number; open_shipments: number };
  growth: GrowthSeries[];
  /** Which blocks are showing example data. */
  sample: { auctions: boolean; growth: boolean };
};
const GROWTH_DAYS = 180;
export async function homeData(forceSample = false, now = Date.now()): Promise<HomeData> {
  await settleAuctions(now);
  const today = spParts(now).date, since = spParts(now - GROWTH_DAYS * 86_400_000).date;
  // The bot records the size of each group when it changes; opening the home also records today's, so the line reaches the present.
  await db().prepare("INSERT INTO group_sizes (jid,day,size) SELECT jid, ?, size FROM bot_groups ON CONFLICT (jid,day) DO UPDATE SET size=excluded.size").bind(today).run();
  const [groups, upcoming, auctions, totals, sizes] = await Promise.all([
    db().prepare("SELECT jid,subject,size FROM bot_groups ORDER BY subject").all<Group>(),
    db().prepare(`SELECT a.id,a.name,a.status,a.starts_at,(SELECT count(*) FROM auction_cards c WHERE c.auction_id=a.id) AS cards
      FROM auctions a WHERE a.status IN ('draft','scheduled','running') ORDER BY (a.status='draft'), a.starts_at NULLS LAST, a.created_at DESC LIMIT 5`).all<HomeData["upcoming"][number]>(),
    db().prepare(`${AUCTION_RESULTS} LIMIT 6`).all<AuctionResult>(),
    db().prepare(`SELECT
        (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w JOIN auctions a ON a.id=w.auction_id AND a.status='finished' WHERE w.paid_at IS NULL) AS pending_cents,
        (SELECT count(*) FROM auction_awards w JOIN auctions a ON a.id=w.auction_id AND a.status='finished' WHERE w.paid_at IS NULL) AS pending_cards,
        (SELECT count(*) FROM auction_awards WHERE paid_at IS NOT NULL AND order_id IS NULL) AS vault_cards,
        (SELECT count(*) FROM orders o LEFT JOIN shipment_jobs s ON s.order_id=o.id WHERE o.mode='shipping' AND o.status='pago_pronto_envio' AND s.status IS DISTINCT FROM 'issued') AS open_shipments`)
      .first<HomeData["totals"]>(),
    db().prepare("SELECT jid,day,size FROM group_sizes WHERE day>=? ORDER BY day").bind(since).all<{ jid: string; day: string; size: number }>(),
  ]);
  const example = sampleHome(now);
  const noAuctions = forceSample || auctions.results.length === 0, noGrowth = forceSample || groups.results.length === 0;
  return {
    groups: groups.results, upcoming: upcoming.results,
    auctions: noAuctions ? example.auctions : auctions.results,
    totals: noAuctions ? example.totals : totals ?? { pending_cents: 0, pending_cards: 0, vault_cards: 0, open_shipments: 0 },
    growth: noGrowth ? example.growth : groups.results.map(g => ({ ...g, points: sizes.results.filter(p => p.jid === g.jid).map(({ day, size }) => ({ day, size })) })),
    sample: { auctions: noAuctions, growth: noGrowth },
  };
}

// ---------- clients ----------
export type ClientRow = {
  id: string; name: string | null; phone: string | null; email: string | null; status: string;
  awards: number; auctions: number; total_cents: number; pending_cents: number; vault_cards: number; last_vote_at: number | null;
};
const MAX_CLIENTS = 300;
/** Participants with what they won so far (biggest buyers first). `q` filters by name, phone or e-mail. */
export async function clientRows(q: string, forceSample = false, now = Date.now()): Promise<{ clients: ClientRow[]; sample: boolean }> {
  if (forceSample) return { clients: sampleClients(now), sample: true };
  const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, digits = q.replace(/\D/g, "");
  const rows = await db().prepare(`SELECT p.id,p.name,p.phone,p.email,p.status,
      (SELECT count(*) FROM auction_awards w WHERE w.participant_id=p.id) AS awards,
      (SELECT count(DISTINCT w.auction_id) FROM auction_awards w WHERE w.participant_id=p.id) AS auctions,
      (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w WHERE w.participant_id=p.id) AS total_cents,
      (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w JOIN auctions a ON a.id=w.auction_id AND a.status='finished' WHERE w.participant_id=p.id AND w.paid_at IS NULL) AS pending_cents,
      (SELECT count(*) FROM auction_awards w WHERE w.participant_id=p.id AND w.paid_at IS NOT NULL AND w.order_id IS NULL) AS vault_cards,
      (SELECT max(e.voted_at) FROM poll_vote_events e WHERE e.participant_id=p.id) AS last_vote_at
    FROM participants p
    WHERE ? = '' OR p.name ILIKE ? OR p.email ILIKE ? OR (? <> '' AND p.phone LIKE ?)
    ORDER BY total_cents DESC, last_vote_at DESC NULLS LAST, p.name NULLS LAST LIMIT ${MAX_CLIENTS}`)
    .bind(q, like, like, digits, `%${digits}%`).all<ClientRow>();
  // Examples only while nobody exists at all; a search with no match is a real, empty answer.
  if (!rows.results.length && !q && !await db().prepare("SELECT 1 AS x FROM participants LIMIT 1").first()) return { clients: sampleClients(now), sample: true };
  return { clients: rows.results, sample: false };
}

export type ClientData = {
  client: { id: string; name: string | null; phone: string | null; pending_phone: string | null; email: string | null; cpf: string | null; status: string; notes: string | null; created_at: number };
  addresses: Address[]; cards: VaultCard[]; shipments: VaultShipment[];
  activity: { votes: number; auctions: number; last_vote_at: number | null };
  sample: boolean;
};
/** Id of the example client: /equipe/clientes/exemplo shows the page filled with example data. */
export const SAMPLE_CLIENT = "exemplo";
/** One participant: contact, shipping data, what they won (with payment and vault state) and their shipments. */
export async function clientData(id: string, now = Date.now()): Promise<ClientData> {
  if (id === SAMPLE_CLIENT) return sampleClient(now);
  const client = await db().prepare("SELECT id,name,phone,pending_phone,email,cpf,status,notes,created_at FROM participants WHERE id=?").bind(id).first<ClientData["client"]>();
  if (!client) throw new AppError("Cliente não encontrado.", 404);
  const [addresses, cards, shipments, activity] = await Promise.all([
    db().prepare(`SELECT id,label,recipient,cep,street,number,complement,district,city,state,is_default
      FROM addresses WHERE participant_id=? ORDER BY is_default DESC, created_at ASC`).bind(id).all<Address>(),
    participantCards(id), participantShipments(id),
    db().prepare(`SELECT count(*) AS votes, count(DISTINCT c.auction_id) AS auctions, max(e.voted_at) AS last_vote_at
      FROM poll_vote_events e LEFT JOIN auction_cards c ON c.poll_id=e.poll_id WHERE e.participant_id=?`).bind(id).first<ClientData["activity"]>(),
  ]);
  return { client, addresses: addresses.results, cards, shipments, activity: activity ?? { votes: 0, auctions: 0, last_vote_at: null }, sample: false };
}

// ---------- overview ----------
export type OverviewData = {
  totals: {
    auctions: number; published: number; sold: number; total_cents: number; base_cents: number; buyers: number; bids: number; participants: number;
    paid_cents: number; pending_cents: number; vault_cards: number; shipped_cards: number;
  };
  months: { month: string; auctions: number; sold: number; total_cents: number }[];
  auctions: AuctionResult[];
  top: { id: string; name: string; number: string | null; state: string; auction_id: string; auction_name: string; amount_cents: number; base_cents: number | null; buyer: string | null }[];
  disputed: { id: string; name: string; number: string | null; auction_id: string; auction_name: string; bids: number; bidders: number; amount_cents: number | null }[];
  buyers: { id: string; name: string | null; phone: string | null; auctions: number; cards: number; total_cents: number }[];
  kinds: { kind: string; cards: number; sold: number; total_cents: number }[];
  languages: { language: string; cards: number; sold: number; total_cents: number }[];
  sample: boolean;
};
const LIST_MAX = 100;
/** Everything the finished auctions recorded. The lists come capped at LIST_MAX rows; the page shows them a few at a time. */
export async function overviewData(forceSample = false, now = Date.now()): Promise<OverviewData> {
  await settleAuctions(now);
  if (forceSample) return sampleOverview(now);
  const month = `to_char(to_timestamp(a.ends_at / 1000.0) AT TIME ZONE '${TIME_ZONE}', 'YYYY-MM')`;
  const finished = "JOIN auctions a ON a.id=c.auction_id AND a.status='finished'";
  // A bid is a vote with a chosen value, cast before the auction closed, by someone who is not blocked.
  const bid = `JOIN poll_vote_events e ON e.poll_id=c.poll_id AND e.selected<>'[]' AND e.voted_at<=a.ends_at
    AND NOT EXISTS (SELECT 1 FROM participants pa WHERE pa.id=e.participant_id AND pa.status='blocked')`;
  const breakdown = (column: string) => `SELECT c.${column}, count(*) AS cards, count(w.id) AS sold, COALESCE(sum(w.amount_cents),0) AS total_cents
    FROM auction_cards c ${finished} LEFT JOIN auction_awards w ON w.card_id=c.id WHERE c.status IN ('sold','unsold') GROUP BY 1 ORDER BY total_cents DESC, cards DESC`;
  const [totals, votes, months, auctions, top, disputed, buyers, kinds, languages] = await Promise.all([
    db().prepare(`SELECT (SELECT count(*) FROM auctions WHERE status='finished') AS auctions,
        (SELECT count(*) FROM auction_cards c ${finished} WHERE c.status IN ('sold','unsold')) AS published,
        count(*) AS sold, COALESCE(sum(w.amount_cents),0) AS total_cents, COALESCE(sum(c.base_cents),0) AS base_cents,
        count(DISTINCT COALESCE(w.participant_id, w.voter_jid)) AS buyers,
        COALESCE(sum(w.amount_cents) FILTER (WHERE w.paid_at IS NOT NULL),0) AS paid_cents,
        COALESCE(sum(w.amount_cents) FILTER (WHERE w.paid_at IS NULL),0) AS pending_cents,
        count(*) FILTER (WHERE w.paid_at IS NOT NULL AND w.order_id IS NULL) AS vault_cards,
        count(*) FILTER (WHERE s.status='issued') AS shipped_cards
      FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id ${finished} LEFT JOIN shipment_jobs s ON s.order_id=w.order_id`).first<OverviewData["totals"]>(),
    db().prepare(`SELECT count(e.id) AS bids, count(DISTINCT e.voter_jid) AS participants FROM auction_cards c ${finished} ${bid}`).first<{ bids: number; participants: number }>(),
    db().prepare(`SELECT ${month} AS month, count(DISTINCT a.id) AS auctions, count(w.id) AS sold, COALESCE(sum(w.amount_cents),0) AS total_cents
      FROM auctions a LEFT JOIN auction_awards w ON w.auction_id=a.id WHERE a.status='finished' GROUP BY 1 ORDER BY 1 DESC LIMIT 12`).all<OverviewData["months"][number]>(),
    db().prepare(`${AUCTION_RESULTS} LIMIT ${LIST_MAX}`).all<AuctionResult>(),
    db().prepare(`SELECT c.id,c.name,c.number,CASE WHEN c.kind='graded' THEN trim(COALESCE(c.grader,'') || ' ' || COALESCE(c.grade,'')) ELSE COALESCE(c.condition,'') END AS state,
        a.id AS auction_id,a.name AS auction_name,w.amount_cents,c.base_cents,COALESCE(p.name, '+' || COALESCE(p.phone, w.voter_phone)) AS buyer
      FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id ${finished} LEFT JOIN participants p ON p.id=w.participant_id
      ORDER BY w.amount_cents DESC LIMIT ${LIST_MAX}`).all<OverviewData["top"][number]>(),
    db().prepare(`SELECT c.id,c.name,c.number,a.id AS auction_id,a.name AS auction_name,count(e.id) AS bids,count(DISTINCT e.voter_jid) AS bidders,w.amount_cents
      FROM auction_cards c ${finished} ${bid} LEFT JOIN auction_awards w ON w.card_id=c.id
      GROUP BY c.id,c.name,c.number,a.id,a.name,w.amount_cents ORDER BY bids DESC, bidders DESC LIMIT ${LIST_MAX}`).all<OverviewData["disputed"][number]>(),
    db().prepare(`SELECT p.id,p.name,p.phone,count(DISTINCT w.auction_id) AS auctions,count(*) AS cards,sum(w.amount_cents) AS total_cents
      FROM auction_awards w JOIN participants p ON p.id=w.participant_id GROUP BY p.id,p.name,p.phone
      ORDER BY total_cents DESC, auctions DESC LIMIT ${LIST_MAX}`).all<OverviewData["buyers"][number]>(),
    db().prepare(breakdown("kind")).all<OverviewData["kinds"][number]>(),
    db().prepare(breakdown("language")).all<OverviewData["languages"][number]>(),
  ]);
  if (!totals?.auctions) return sampleOverview(now);
  return {
    totals: { ...totals, bids: votes?.bids ?? 0, participants: votes?.participants ?? 0 },
    months: months.results.reverse(), auctions: auctions.results, top: top.results, disputed: disputed.results, buyers: buyers.results,
    kinds: kinds.results, languages: languages.results, sample: false,
  };
}
