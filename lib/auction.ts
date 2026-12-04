// Auction rules shared by the staff forms and (later) the auction engine. Pure functions, no I/O.

/** Card languages, as written in the poll title. */
export const CARD_LANGUAGES = [
  ["PT", "Português"], ["EN", "Inglês"], ["JP", "Japonês"], ["ES", "Espanhol"], ["IT", "Italiano"],
  ["FR", "Francês"], ["DE", "Alemão"], ["KO", "Coreano"], ["ZH", "Chinês"],
] as const;
/** Card conditions (same scale as Liga Pokémon). */
export const CARD_CONDITIONS = [
  ["M", "Nova (Mint)"], ["NM", "Praticamente nova"], ["SP", "Pouco jogada"], ["MP", "Moderadamente jogada"],
  ["HP", "Muito jogada"], ["D", "Danificada"],
] as const;
/** A poll has at most 5 options, including the starting bid; the last one closes the card. */
export const BID_OPTIONS = 5;

/** "50", "50,5", "1.250,00", "R$ 50" → cents. null when it is not a positive amount. */
export function parseMoney(text: string) {
  const clean = text.replace(/[R$\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 && cents <= 100_000_000 ? cents : null;
}
/** 5000 → "R$ 50", 5050 → "R$ 50,50", 125000 → "R$ 1.250". */
export function formatMoney(cents: number) {
  return `R$ ${(cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}
/** Default raise between options, by starting bid. The form lets staff change it. */
export function suggestedIncrement(startCents: number) {
  if (startCents <= 2_000) return 100;
  if (startCents <= 5_000) return 200;
  if (startCents <= 20_000) return 500;
  if (startCents <= 50_000) return 1_000;
  if (startCents <= 100_000) return 2_000;
  return 5_000;
}
/** The 5 poll options: starting bid plus 4 raises. */
export function bidValues(startCents: number, incrementCents: number) {
  return Array.from({ length: BID_OPTIONS }, (_, i) => startCents + i * incrementCents);
}
export function bidOptions(startCents: number, incrementCents: number) {
  return bidValues(startCents, incrementCents).map((cents, i) => i === BID_OPTIONS - 1 ? `${formatMoney(cents)} (arremate)` : formatMoney(cents));
}
/** Where the base value of a card comes from: eBay for graded cards, Liga for the others. */
export const referenceName = (kind: string) => kind === "graded" ? "eBay" : "Liga";
/** Poll title, as in "PT · Charizard ex 223/197 (NM) - Liga R$ 120": language, name, condition and the base value. */
export function pollTitle(card: { language: string; name: string; condition: string; baseCents: number; reference?: string }) {
  return `${card.language} · ${card.name.trim().replace(/\s+/g, " ")} (${card.condition}) - ${card.reference ?? "Liga"} ${formatMoney(card.baseCents)}`;
}

// ---- Cards in an auction ----
export const CARD_KINDS = [["raw", "Não graduada"], ["graded", "Graduada"]] as const;
/** Grading companies offered in the form; "Outra" lets staff type another name. */
export const CARD_GRADERS = ["PSA", "BGS", "CGC"] as const;
/** What a card needs before it can be published. Drafts may have any of these empty. */
export type CardData = {
  name: string; number?: string | null; language: string;
  kind: string; condition?: string | null; grader?: string | null; grade?: string | null;
  baseCents?: number | null; startCents?: number | null; incrementCents?: number | null;
  frontUrl?: string | null; backUrl?: string | null; mediaUrl?: string | null;
  /** Whose card it is (card_owners.id) and the share of the sale the store keeps, in basis points (1250 = 12.5%). */
  ownerId?: string | null; commissionBps?: number | null;
};
/** "12", "12,5", "12.5%" → basis points (1250). null when it is not a percentage from 0 to 100. */
export function parsePercent(text: string) {
  const clean = text.replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(clean)) return null;
  const bps = Math.round(Number(clean) * 100);
  return bps <= 10_000 ? bps : null;
}
/** 1250 → "12,5%". */
export const formatPercent = (bps: number) => `${(bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
/** What the store keeps from a sale: the card's commission over the amount it was sold for. */
export const commissionCents = (amountCents: number, bps: number | null | undefined) => Math.round(amountCents * (bps ?? 0) / 10_000);
/** Days buyers have to pay after the auction ends, unless the auction says otherwise. */
export const DEFAULT_PAYMENT_DAYS = 7;
/** "9,5" → "9.5". Grades are kept as text so they stay exactly as graded. */
export const normalGrade = (text: string) => text.trim().replace(",", ".");
/**
 * Checks a grade against the grader's scale: PSA uses 1–10 with half points only from 1.5 to 8.5;
 * BGS and CGC use 1–10 in half points; other graders accept 1–10 with one decimal.
 */
export function gradeError(grader: string, grade: string) {
  const text = normalGrade(grade);
  if (!/^\d{1,2}(\.\d)?$/.test(text)) return "Informe a nota com números, como 9 ou 9,5.";
  const value = Number(text), half = value % 1 !== 0;
  if (value < 1 || value > 10) return "A nota vai de 1 a 10.";
  const known = grader === "PSA" || grader === "BGS" || grader === "CGC";
  if (known && half && value % 1 !== 0.5) return `A ${grader} só usa notas inteiras ou com meio ponto.`;
  if (grader === "PSA" && half && (value < 1.5 || value > 8.5)) return "A PSA só usa meio ponto entre 1,5 e 8,5.";
  return null;
}
/** "NM" for a raw card, "PSA 9.5" for a graded one. */
export function cardState(card: Pick<CardData, "kind" | "condition" | "grader" | "grade">) {
  return card.kind === "graded" ? `${card.grader ?? ""} ${card.grade ?? ""}`.trim() : card.condition ?? "";
}
/** Card name with its number, as shown in the group. */
export const cardLabel = (card: Pick<CardData, "name" | "number">) => [card.name, card.number].map(v => (v ?? "").trim()).filter(Boolean).join(" ");
/** First thing missing for publication, or null when the card is ready. */
export function cardProblem(card: CardData) {
  if (!card.name.trim()) return "informe o nome";
  if (!CARD_LANGUAGES.some(([code]) => code === card.language)) return "escolha o idioma";
  if (card.kind === "graded") {
    if (!card.grader?.trim()) return "informe a graduadora";
    const problem = gradeError(card.grader.trim(), card.grade ?? "");
    if (problem) return problem.charAt(0).toLowerCase() + problem.slice(1, -1);
  } else if (!CARD_CONDITIONS.some(([code]) => code === card.condition)) return "escolha a condição";
  if (!card.baseCents) return `informe o valor base (${referenceName(card.kind)})`;
  if (!card.startCents) return "informe o valor inicial";
  if (!card.incrementCents) return "informe o incremento";
  if (!card.frontUrl) return "envie a foto da frente";
  return null;
}
/** Poll title of a complete card (same format as the hand-made card poll). */
export function cardTitle(card: CardData) {
  return pollTitle({ language: card.language, name: cardLabel(card), condition: cardState(card), baseCents: card.baseCents ?? 0, reference: referenceName(card.kind) });
}

// ---- Who wins a card ----
export type Bid = { id: string; voterKey: string; selected: string[]; votedAt: number };
/**
 * The winner is whoever voted first on the highest option that has a vote; the 5th option is the
 * highest, so its first voter wins. Only the vote each person has in force counts (their latest one),
 * and votes after `endsAt` are ignored. `bids` must be in the order they were cast.
 */
export function standing(options: string[], bids: Bid[], endsAt: number | null) {
  const inForce = new Map<string, { bid: Bid; index: number }>();
  let count = 0;
  for (const bid of bids) {
    if (endsAt !== null && bid.votedAt > endsAt) continue;
    const index = Math.max(-1, ...bid.selected.map(option => options.indexOf(option)));
    if (index < 0) inForce.delete(bid.voterKey); // vote removed
    else { inForce.delete(bid.voterKey); inForce.set(bid.voterKey, { bid, index }); count++; }
  }
  let leader: { bid: Bid; index: number } | null = null;
  for (const entry of inForce.values()) {
    if (!leader || entry.index > leader.index || (entry.index === leader.index && entry.bid.votedAt < leader.bid.votedAt)) leader = entry;
  }
  return { leader, bids: count, voters: [...inForce.keys()] };
}
