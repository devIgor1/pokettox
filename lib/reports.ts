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
/** What the store recorded about one participant. `on_time` and `late` count awards against their auction's payment deadline. */
export type ClientStats = {
  id: string; name: string | null; phone: string | null; email: string | null; status: string;
  /** Where the participant lives: city and state (UF) of the main address, when there is one. */
  city: string | null; state: string | null;
  awards: number; auctions: number; total_cents: number; paid_cents: number; pending_cents: number; vault_cards: number;
  on_time: number; late: number; last_vote_at: number | null;
};
export type ClientTier = "ouro" | "prata" | "bronze" | "atencao";
/** A client with their place in the ranking. Who never won a card has no score, tier or position. */
export type ClientRow = ClientStats & {
  score: number | null; tier: ClientTier | null; position: number | null;
  /** Points behind the score: volume won (up to 40), share already paid (up to 30), paid within the deadline (up to 30). */
  points: { volume: number; paid: number; punctual: number } | null;
};
export const CLIENT_SORTS = ["rank", "total", "cards", "vote"] as const;
export type ClientSort = typeof CLIENT_SORTS[number];
export type ClientFilter = { q?: string; state?: string; pending?: boolean; sort?: ClientSort };
export type ClientList = { clients: ClientRow[]; regions: { state: string; clients: number }[]; total: number; sample: boolean };
const MAX_CLIENTS = 300;

/**
 * Scores who already won a card, from 0 to 100, and numbers them from the best score down:
 * up to 40 points for the total won (place among the buyers), up to 30 for the share of it already paid,
 * up to 30 for the awards paid within the deadline (who was never late keeps all 30).
 */
export function rankClients(rows: ClientStats[]): ClientRow[] {
  const totals = rows.filter(r => r.awards > 0).map(r => r.total_cents);
  const scored = rows.map((r): ClientRow => {
    if (!r.awards) return { ...r, score: null, tier: null, position: null, points: null };
    const owed = r.paid_cents + r.pending_cents, judged = r.on_time + r.late;
    const points = {
      volume: Math.round(40 * totals.filter(t => t <= r.total_cents).length / totals.length),
      paid: Math.round(30 * (owed ? r.paid_cents / owed : 1)),
      punctual: Math.round(30 * (judged ? r.on_time / judged : 1)),
    };
    const score = points.volume + points.paid + points.punctual;
    return { ...r, score, tier: score >= 80 ? "ouro" : score >= 60 ? "prata" : score >= 40 ? "bronze" : "atencao", position: null, points };
  });
  scored.filter(r => r.score !== null).sort((a, b) => b.score! - a.score! || b.total_cents - a.total_cents || b.awards - a.awards)
    .forEach((r, i) => { r.position = i + 1; });
  return scored;
}
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const SORTS: Record<ClientSort, (a: ClientRow, b: ClientRow) => number> = {
  rank: (a, b) => (a.position ?? Infinity) - (b.position ?? Infinity),
  total: (a, b) => b.total_cents - a.total_cents,
  cards: (a, b) => b.awards - a.awards,
  vote: (a, b) => (b.last_vote_at ?? 0) - (a.last_vote_at ?? 0),
};
/**
 * Participants with what they won, owe and keep, and their place in the ranking. The ranking always counts
 * everyone; the filter (name, phone or e-mail; state; only who owes) and the order only choose what is listed.
 */
export async function clientRows(filter: ClientFilter = {}, forceSample = false, now = Date.now()): Promise<ClientList> {
  const due = "a.ends_at + a.payment_days * 86400000::bigint";
  const stored = forceSample ? [] : (await db().prepare(`SELECT p.id,p.name,p.phone,p.email,p.status,ad.city,ad.state,
      COALESCE(w.awards,0) AS awards, COALESCE(w.auctions,0) AS auctions, COALESCE(w.total_cents,0) AS total_cents, COALESCE(w.paid_cents,0) AS paid_cents,
      COALESCE(w.pending_cents,0) AS pending_cents, COALESCE(w.vault_cards,0) AS vault_cards, COALESCE(w.on_time,0) AS on_time, COALESCE(w.late,0) AS late, v.last_vote_at
    FROM participants p
    LEFT JOIN LATERAL (SELECT city,state FROM addresses WHERE participant_id=p.id ORDER BY is_default DESC, created_at ASC LIMIT 1) ad ON true
    LEFT JOIN (SELECT w.participant_id, count(*) AS awards, count(DISTINCT w.auction_id) AS auctions, sum(w.amount_cents) AS total_cents,
        sum(w.amount_cents) FILTER (WHERE w.paid_at IS NOT NULL) AS paid_cents,
        sum(w.amount_cents) FILTER (WHERE w.paid_at IS NULL AND a.status='finished') AS pending_cents,
        count(*) FILTER (WHERE w.paid_at IS NOT NULL AND w.order_id IS NULL) AS vault_cards,
        count(*) FILTER (WHERE w.paid_at IS NOT NULL AND w.paid_at <= ${due}) AS on_time,
        count(*) FILTER (WHERE a.status='finished' AND COALESCE(w.paid_at, ?::bigint) > ${due}) AS late
      FROM auction_awards w JOIN auctions a ON a.id=w.auction_id WHERE w.participant_id IS NOT NULL GROUP BY 1) w ON w.participant_id=p.id
    LEFT JOIN (SELECT participant_id, max(voted_at) AS last_vote_at FROM poll_vote_events WHERE participant_id IS NOT NULL GROUP BY 1) v ON v.participant_id=p.id`)
    .bind(now).all<ClientStats>()).results;
  // Examples only while nobody exists at all; a filter with no match is a real, empty answer.
  const sample = stored.length === 0, all = rankClients(sample ? sampleClients(now) : stored);
  const q = plain(filter.q ?? ""), digits = q.replace(/\D/g, "");
  const regions = new Map<string, number>();
  for (const c of all) if (c.state) regions.set(c.state, (regions.get(c.state) ?? 0) + 1);
  const clients = all.filter(c => (!q || plain(c.name ?? "").includes(q) || plain(c.email ?? "").includes(q) || Boolean(digits && c.phone?.includes(digits)))
    && (!filter.state || c.state === filter.state) && (!filter.pending || c.pending_cents > 0))
    .sort((a, b) => SORTS[filter.sort ?? "rank"](a, b) || b.total_cents - a.total_cents || (b.last_vote_at ?? 0) - (a.last_vote_at ?? 0) || (a.name ?? "\uffff").localeCompare(b.name ?? "\uffff", "pt-BR"));
  return { clients: clients.slice(0, MAX_CLIENTS), regions: [...regions].map(([state, n]) => ({ state, clients: n })).sort((a, b) => a.state.localeCompare(b.state)), total: clients.length, sample };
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
  /** Sales per owner of the cards (consigned or the store's own). `id` null gathers the cards with no owner informed. */
  owners: { id: string | null; name: string | null; cards: number; sold: number; total_cents: number; paid_cents: number; commission_cents: number; payout_cents: number }[];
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
  const [totals, votes, months, auctions, top, disputed, buyers, kinds, languages, owners] = await Promise.all([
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
    // The store's commission is each card's own percentage over what it sold for, rounded per card (as in the auction page).
    db().prepare(`SELECT o.id,o.name,count(*) AS cards,count(w.id) AS sold,COALESCE(sum(w.amount_cents),0) AS total_cents,
        COALESCE(sum(w.amount_cents) FILTER (WHERE w.paid_at IS NOT NULL),0) AS paid_cents,
        COALESCE(sum(round(w.amount_cents * c.commission_bps / 10000.0)),0)::bigint AS commission_cents
      FROM auction_cards c ${finished} LEFT JOIN card_owners o ON o.id=c.owner_id LEFT JOIN auction_awards w ON w.card_id=c.id
      WHERE c.status IN ('sold','unsold') GROUP BY o.id,o.name ORDER BY (o.id IS NULL), total_cents DESC, cards DESC`).all<Omit<OverviewData["owners"][number], "payout_cents">>(),
  ]);
  if (!totals?.auctions) return sampleOverview(now);
  return {
    totals: { ...totals, bids: votes?.bids ?? 0, participants: votes?.participants ?? 0 },
    months: months.results.reverse(), auctions: auctions.results, top: top.results, disputed: disputed.results, buyers: buyers.results,
    kinds: kinds.results, languages: languages.results,
    owners: owners.results.map(o => ({ ...o, commission_cents: Number(o.commission_cents), payout_cents: o.total_cents - Number(o.commission_cents) })), sample: false,
  };
}
