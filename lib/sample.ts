// Example data, shown (always marked as an example) while the store has no auctions, clients or results
// of its own, so the layout of each page can be judged before the first auction. Real data replaces it by
// itself: see where each function is called (lib/site.ts, lib/reports.ts, app/api/account/route.ts).
// Everything here is made up. When the examples are no longer wanted, delete this file and its callers' branches.
import { spParts, spToMs } from "./time";
import type { SiteEvent } from "./site";
import type { AuctionResult, ClientData, ClientStats, HomeData, OverviewData } from "./reports";
import type { VaultCard, VaultShipment } from "./vault";

const DAY = 86_400_000;
/** São Paulo wall time, `days` from now. */
const at = (now: number, days: number, time: string) => spToMs(spParts(now + days * DAY).date, time) ?? now + days * DAY;

export function sampleEvents(now: number): SiteEvent[] {
  const event = (id: number, name: string, days: number, cards: number, status: SiteEvent["status"]): SiteEvent =>
    ({ id: `exemplo-evento-${id}`, name, starts_at: at(now, days, "20:00"), ends_at: at(now, days, "23:30"), cards, status, cover: null });
  return [
    event(1, "Leilão #10 · Clássicas da era WOTC", -12, 18, "finished"),
    event(2, "Leilão #11 · Escarlate e Violeta", -5, 24, "finished"),
    event(3, "Leilão #12 · Graduadas PSA e CGC", 2, 16, "scheduled"),
    event(4, "Leilão relâmpago · Japonesas", 6, 12, "scheduled"),
    event(5, "Leilão #13 · Treinadores full art", 9, 20, "scheduled"),
    event(6, "Leilão #14 · Especial de fim de mês", 23, 30, "scheduled"),
  ];
}

// [name, number, language, kind, condition | grader, grade, value in cents]
const CARDS: [string, string, string, "raw" | "graded", string, string | null, number][] = [
  ["Umbreon VMAX", "215/203", "EN", "graded", "PSA", "9", 480_000],
  ["Giratina V", "186/196", "EN", "graded", "CGC", "9.5", 230_000],
  ["Gengar VMAX", "271/264", "EN", "graded", "PSA", "10", 195_000],
  ["Rayquaza VMAX", "218/203", "EN", "raw", "SP", null, 125_000],
  ["Lugia V", "186/195", "EN", "raw", "NM", null, 89_000],
  ["Charizard ex", "199/165", "EN", "raw", "NM", null, 62_000],
  ["Blastoise ex", "200/165", "PT", "raw", "NM", null, 31_000],
  ["Gardevoir ex", "245/198", "EN", "raw", "NM", null, 26_000],
  ["Mew ex", "205/165", "EN", "raw", "NM", null, 19_000],
  ["Mewtwo", "150/165", "JP", "raw", "NM", null, 14_000],
  ["Pikachu", "173/165", "PT", "raw", "NM", null, 8_500],
  ["Eevee", "188/091", "JP", "raw", "M", null, 7_500],
];
const AUCTIONS = [
  ["exemplo-leilao-12", "Leilão #12 · Graduadas PSA e CGC", 3], ["exemplo-leilao-11", "Leilão #11 · Escarlate e Violeta", 10],
  ["exemplo-leilao-10", "Leilão #10 · Clássicas da era WOTC", 17], ["exemplo-leilao-9", "Leilão #9 · Japonesas", 24],
] as const;
const PEOPLE = ["Marina Albuquerque", "Rafael Tavares", "Bruno Nakamura", "Camila Duarte", "Thiago Peixoto", "Letícia Moraes", "Igor Santana", "Paula Rezende"];
const samplePhone = (i: number) => `55119000000${String(i + 1).padStart(2, "0")}`;

/** The cards of one example buyer: two waiting for payment, five in the vault, two on the way, three delivered. */
function sampleCards(now: number): VaultCard[] {
  const states: VaultCard["state"][] = ["pending", "vault", "vault", "shipping", "vault", "pending", "shipped", "vault", "shipped", "shipping", "vault", "shipped"];
  return CARDS.map(([name, number, language, kind, mark, grade, amount_cents], i): VaultCard => {
    const [auction_id, auction_name, days] = AUCTIONS[i % AUCTIONS.length], state = states[i], ends_at = at(now, -days, "23:30");
    return {
      id: `exemplo-carta-${i + 1}`, auction_id, auction_name, ends_at, due_at: ends_at + 7 * DAY, name, number, language, kind,
      condition: kind === "raw" ? mark : null, grader: kind === "graded" ? mark : null, grade, front_url: null, amount_cents, source: "bot",
      paid_at: state === "pending" ? null : ends_at + DAY, paid_by: state === "pending" ? null : "equipe@exemplo.com",
      order_id: state === "shipping" ? "PC-EXEMPLO-0002" : state === "shipped" ? "PC-EXEMPLO-0001" : null, state,
    };
  }).sort((a, b) => (b.ends_at ?? 0) - (a.ends_at ?? 0));
}
function sampleShipments(now: number): VaultShipment[] {
  return [
    { id: "PC-EXEMPLO-0002", status: "pago_pronto_envio", service: "SEDEX", total_cents: 4_890, created_at: now - 2 * DAY, paid_at: now - 2 * DAY, shipment_status: "waiting_payment", tracking: null, city: "São Paulo", state: "SP", cards: 2 },
    { id: "PC-EXEMPLO-0001", status: "pago_pronto_envio", service: "PAC", total_cents: 3_270, created_at: now - 20 * DAY, paid_at: now - 20 * DAY, shipment_status: "issued", tracking: "AA123456789BR", city: "São Paulo", state: "SP", cards: 3 },
  ];
}
/** What the participant's own vault page shows as an example. */
export const sampleAccount = (now: number) => ({ cards: sampleCards(now), shipments: sampleShipments(now) });

function sampleAuctions(now: number): AuctionResult[] {
  const numbers = [[16, 14, 1_284_000, 1_150_000, 96, 41, 11], [24, 21, 742_500, 705_000, 133, 52, 15], [18, 15, 918_000, 860_000, 88, 37, 9], [12, 12, 356_000, 349_000, 71, 33, 8],
    [20, 16, 604_000, 590_000, 79, 30, 10], [14, 11, 288_500, 301_000, 52, 24, 7]];
  const names = [...AUCTIONS.map(a => a[1]), "Leilão #8 · Treinadores full art", "Leilão #7 · Estreia do grupo"];
  return numbers.map(([cards, sold, total_cents, base_cents, bids, participants, buyers], i) =>
    ({ id: `exemplo-leilao-${12 - i}`, name: names[i], ends_at: at(now, -3 - i * 7, "23:30"), cards, sold, total_cents, base_cents, bids, participants, buyers }));
}

export function sampleHome(now: number): Pick<HomeData, "auctions" | "totals" | "growth"> {
  // A group that grew from 148 to 312 members in 12 weeks, a little faster on auction weeks.
  const sizes = [148, 156, 171, 179, 198, 214, 221, 243, 262, 271, 290, 304, 312];
  return {
    auctions: sampleAuctions(now),
    totals: { pending_cents: 724_000, pending_cards: 9, vault_cards: 47, open_shipments: 3 },
    growth: [{ jid: "exemplo@g.us", subject: "Pokéttox · Leilões", size: sizes[sizes.length - 1], points: sizes.map((size, i) => ({ day: spParts(now - (sizes.length - 1 - i) * 7 * DAY).date, size })) }],
  };
}

export function sampleClients(now: number): ClientStats[] {
  // awards, auctions, total, pending, in the vault, paid within the deadline, paid late or overdue
  const rows = [[12, 4, 1_287_000, 542_000, 5, 8, 0], [7, 3, 864_000, 0, 4, 7, 0], [6, 4, 512_500, 125_000, 2, 3, 3], [5, 2, 298_000, 0, 5, 4, 1], [3, 2, 141_000, 31_000, 0, 2, 0], [2, 1, 84_500, 0, 2, 2, 0], [1, 1, 26_000, 26_000, 0, 0, 1], [0, 0, 0, 0, 0, 0, 0]];
  const homes = [["São Paulo", "SP"], ["Rio de Janeiro", "RJ"], ["Belo Horizonte", "MG"], ["Campinas", "SP"], ["Curitiba", "PR"], ["Porto Alegre", "RS"], ["Santos", "SP"], [null, null]];
  return rows.map(([awards, auctions, total_cents, pending_cents, vault_cards, on_time, late], i): ClientStats => ({
    id: "exemplo", name: PEOPLE[i], phone: samplePhone(i), email: i % 3 === 2 ? null : `${PEOPLE[i].split(" ")[0].toLowerCase().normalize("NFD").replace(/[^a-z]/g, "")}@exemplo.com`,
    status: i === 6 ? "blocked" : "active", city: homes[i][0], state: homes[i][1], awards, auctions, total_cents, paid_cents: total_cents - pending_cents, pending_cents, vault_cards, on_time, late,
    last_vote_at: awards ? at(now, -3 - i * 2, "22:4" + i) : null,
  }));
}

export function sampleClient(now: number): ClientData {
  return {
    client: { id: "exemplo", name: PEOPLE[0], phone: samplePhone(0), pending_phone: null, email: "marina@exemplo.com", cpf: "00000000000", status: "active",
      notes: "Prefere juntar as cartas do mês e pedir um envio só. Paga por PIX no dia seguinte ao leilão.", created_at: now - 96 * DAY },
    addresses: [
      { id: "exemplo-endereco-1", label: "Casa", recipient: PEOPLE[0], cep: "01310100", street: "Avenida Paulista", number: "1000", complement: "Apto 42", district: "Bela Vista", city: "São Paulo", state: "SP", is_default: 1 },
      { id: "exemplo-endereco-2", label: "Trabalho", recipient: PEOPLE[0], cep: "04538132", street: "Rua Exemplo", number: "250", complement: "", district: "Itaim Bibi", city: "São Paulo", state: "SP", is_default: 0 },
    ],
    cards: sampleCards(now), shipments: sampleShipments(now),
    activity: { votes: 64, auctions: 6, last_vote_at: at(now, -3, "22:47") }, sample: true,
  };
}

export function sampleOverview(now: number): OverviewData {
  const auctions = sampleAuctions(now), sum = (key: keyof AuctionResult) => auctions.reduce((total, a) => total + (a[key] as number), 0);
  const total_cents = sum("total_cents");
  const months = [3, 2, 1, 0].map(back => {
    const d = new Date(now); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - back);
    const [n, sold, cents] = [[1, 11, 288_500], [2, 28, 960_000], [1, 15, 918_000], [2, 35, 2_026_500]][3 - back];
    return { month: d.toISOString().slice(0, 7), auctions: n, sold, total_cents: cents };
  });
  const card = (i: number) => ({ id: `exemplo-carta-${i + 1}`, name: CARDS[i][0], number: CARDS[i][1], auction_id: AUCTIONS[i % 4][0], auction_name: AUCTIONS[i % 4][1] });
  return {
    totals: { auctions: auctions.length, published: sum("cards"), sold: sum("sold"), total_cents, base_cents: sum("base_cents"), buyers: 38, bids: sum("bids"), participants: 86,
      paid_cents: total_cents - 724_000, pending_cents: 724_000, vault_cards: 47, shipped_cards: 33 },
    months, auctions,
    top: CARDS.slice(0, 8).map(([, , , kind, mark, grade, amount_cents], i) => ({ ...card(i), state: kind === "graded" ? `${mark} ${grade}` : mark, amount_cents, base_cents: Math.round(amount_cents * (0.86 + i * 0.03) / 500) * 500, buyer: PEOPLE[i % PEOPLE.length] })),
    disputed: [[0, 14, 9], [5, 12, 8], [2, 11, 7], [4, 9, 7], [3, 9, 6], [1, 8, 5], [10, 7, 6]].map(([i, bids, bidders]) => ({ ...card(i), bids, bidders, amount_cents: CARDS[i][6] })),
    buyers: sampleClients(now).filter(c => c.awards).map(({ id, name, phone, auctions: n, awards, total_cents: cents }) => ({ id, name, phone, auctions: n, cards: awards, total_cents: cents })),
    kinds: [{ kind: "raw", cards: 78, sold: 66, total_cents: 2_417_000 }, { kind: "graded", cards: 26, sold: 23, total_cents: 1_776_000 }],
    languages: [{ language: "EN", cards: 61, sold: 54, total_cents: 2_905_000 }, { language: "JP", cards: 22, sold: 19, total_cents: 742_000 }, { language: "PT", cards: 21, sold: 16, total_cents: 546_000 }],
    // [name, cards, sold, total, paid by the buyers, store commission]; the last row is the cards with no owner informed.
    owners: ([["Pokéttox (loja)", 46, 41, 1_930_000, 1_640_000, 0], ["Ricardo Azevedo", 28, 24, 1_215_000, 987_000, 145_800], ["Helena Duarte", 19, 16, 742_000, 610_000, 111_300], [null, 11, 8, 306_000, 232_000, 0]] as const)
      .map(([name, cards, sold, cents, paid_cents, commission_cents], i) => ({ id: name && `exemplo-dono-${i + 1}`, name, cards, sold, total_cents: cents, paid_cents, commission_cents, payout_cents: cents - commission_cents })),
    sample: true,
  };
}
