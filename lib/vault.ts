// What happens to a card after the auction: payment, vault and shipment. Shared by the participant
// account and the staff panel. No `next/*` imports here.
import { randomUUID } from "node:crypto";
import { AppError, customerSchema, db, hash } from "./server";
import { prepareShipment } from "./shipments";

/**
 * Where a won card is:
 * pending  = the buyer has not paid for it yet (staff confirms the payment);
 * vault    = paid and kept by the store until the buyer asks for the shipment;
 * shipping = in a shipment the buyer asked for (freight waiting for payment, or being prepared);
 * shipped  = the label of that shipment was issued.
 */
export type AwardState = "pending" | "vault" | "shipping" | "shipped";
/** Needs auction_awards as `w` and LEFT JOINs of orders as `o` and shipment_jobs as `s`. */
export const AWARD_STATE = "CASE WHEN w.paid_at IS NULL THEN 'pending' WHEN w.order_id IS NULL THEN 'vault' WHEN s.status='issued' THEN 'shipped' ELSE 'shipping' END";
const AWARD_FROM = `FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id JOIN auctions a ON a.id=w.auction_id
  LEFT JOIN orders o ON o.id=w.order_id LEFT JOIN shipment_jobs s ON s.order_id=o.id`;

export type VaultCard = {
  id: string; auction_id: string; auction_name: string; ends_at: number | null;
  /** Until when the card should be paid: the end of the auction plus its payment days. */
  due_at: number | null;
  name: string; number: string | null; language: string; kind: string; condition: string | null; grader: string | null; grade: string | null;
  front_url: string | null; amount_cents: number; source: string;
  paid_at: number | null; paid_by: string | null; order_id: string | null; state: AwardState;
};
/** Every card a participant won in finished auctions, newest auction first. Nothing counts as won while bids are open. */
export async function participantCards(participantId: string) {
  return (await db().prepare(`SELECT w.id,a.id AS auction_id,a.name AS auction_name,a.ends_at,a.ends_at + a.payment_days * 86400000::bigint AS due_at,c.name,c.number,c.language,c.kind,c.condition,c.grader,c.grade,
      c.front_url,w.amount_cents,w.source,w.paid_at,w.paid_by,w.order_id,${AWARD_STATE} AS state
    ${AWARD_FROM} WHERE w.participant_id=? AND a.status='finished' ORDER BY a.ends_at DESC, c.position LIMIT 500`).bind(participantId).all<VaultCard>()).results;
}

export type VaultShipment = {
  id: string; status: string; service: string | null; total_cents: number | null; created_at: number; paid_at: number | null;
  shipment_status: string | null; tracking: string | null; city: string; state: string; cards: number;
  /** Lets the owner open the payment of this order again (same value the checkout was created with). */
  key?: string;
};
/** Shipments a participant asked for from the vault, newest first. `withKey` is for the participant's own account only. */
export async function participantShipments(participantId: string, withKey = false) {
  const { results } = await db().prepare(`SELECT o.id,o.idempotency_key,o.customer,o.status,o.service,o.total_cents,o.created_at,o.paid_at,s.status AS shipment_status,s.tracking,
      (SELECT count(*) FROM auction_awards w WHERE w.order_id=o.id) AS cards
    FROM orders o LEFT JOIN shipment_jobs s ON s.order_id=o.id WHERE o.participant_id=? ORDER BY o.created_at DESC LIMIT 100`).bind(participantId)
    .all<Omit<VaultShipment, "city" | "state" | "key"> & { idempotency_key: string; customer: string }>();
  return results.map(({ idempotency_key, customer, ...row }): VaultShipment => {
    const to = JSON.parse(customer) as { city: string; state: string };
    return { ...row, city: to.city, state: to.state, ...(withKey ? { key: idempotency_key } : {}) };
  });
}

type Buyer = { id: string; name: string | null; cpf: string | null; phone: string | null; pending_phone: string | null };
/**
 * Turns cards of the vault into a shipping order (the same orders the staff already handles: freight
 * payment, then the label). The declared value is what the buyer paid for the cards, never a number
 * sent by the browser: the freight quote must have been calculated for exactly that amount.
 */
export async function createVaultShipment(buyer: Buyer, input: { awardIds: string[]; addressId: string; quoteId: string }, key: string, quoteOwner: string | undefined, now = Date.now()) {
  const previous = await db().prepare("SELECT id,status,participant_id FROM orders WHERE idempotency_key=?").bind(key).first<{ id: string; status: string; participant_id: string | null }>();
  if (previous) {
    if (previous.participant_id !== buyer.id) throw new AppError("Solicitação inválida. Atualize a página e tente de novo.", 409);
    return { id: previous.id, status: previous.status };
  }
  if (!buyer.name || !buyer.cpf) throw new AppError("Preencha seu nome e CPF no perfil antes de pedir um envio: a transportadora exige esses dados.", 409);
  const ids = [...new Set(input.awardIds)];
  const address = await db().prepare("SELECT recipient,cep,street,number,complement,district,city,state FROM addresses WHERE id=? AND participant_id=?")
    .bind(input.addressId, buyer.id).first<Record<"recipient" | "cep" | "street" | "number" | "complement" | "district" | "city" | "state", string>>();
  if (!address) throw new AppError("Endereço não encontrado. Escolha outro endereço.", 404);
  // Paid cards of this buyer that are not in a shipment yet (awards only exist for finished auctions' winners).
  const available = `id IN (${ids.map(() => "?").join(",")}) AND participant_id=? AND paid_at IS NOT NULL AND order_id IS NULL
    AND auction_id IN (SELECT id FROM auctions WHERE status='finished')`;
  const cards = (await db().prepare(`SELECT amount_cents FROM auction_awards WHERE ${available}`).bind(...ids, buyer.id).all<{ amount_cents: number }>()).results;
  if (cards.length !== ids.length) throw new AppError("Alguma das cartas escolhidas não está mais disponível no cofre. Atualize a página.", 409);
  const declared = cards.reduce((sum, card) => sum + card.amount_cents, 0);
  const quote = quoteOwner ? await db().prepare("SELECT id,service,total_cents,declared_cents FROM quotes WHERE id=? AND owner=? AND cep=? AND expires_at>?")
    .bind(input.quoteId, quoteOwner, address.cep, now).first<{ id: string; service: string; total_cents: number; declared_cents: number }>() : null;
  if (!quote || quote.declared_cents !== declared) throw new AppError("A cotação expirou ou as cartas escolhidas mudaram. Calcule o frete de novo.", 409);
  if (await db().prepare("SELECT 1 AS x FROM orders WHERE quote_id=?").bind(quote.id).first()) throw new AppError("Esta cotação já foi usada. Calcule o frete de novo.", 409);
  const phone = (buyer.phone ?? buyer.pending_phone ?? "").replace(/^55/, "");
  const customer = customerSchema.parse({ name: address.recipient, cpf: buyer.cpf, phone, cep: address.cep, street: address.street, number: address.number,
    complement: address.complement, district: address.district, city: address.city, state: address.state });
  const id = `PC-${randomUUID().toUpperCase()}`;
  const results = await db().batch([
    db().prepare("INSERT INTO orders (id,idempotency_key,fingerprint,customer,mode,service,quote_id,total_cents,status,created_at,participant_id) VALUES (?,?,?,?,'shipping',?,?,?,'aguardando_pagamento',?,?)")
      .bind(id, key, await hash(JSON.stringify({ ids, address: input.addressId, quote: quote.id, buyer: buyer.id })), JSON.stringify(customer), quote.service, quote.id, quote.total_cents, now, buyer.id),
    db().prepare(`UPDATE auction_awards SET order_id=? WHERE ${available}`).bind(id, ...ids, buyer.id),
  ]);
  if (results[1].meta.changes !== ids.length) {
    // Another request took one of the cards in between: undo this order instead of shipping part of it.
    await db().batch([db().prepare("UPDATE auction_awards SET order_id=NULL WHERE order_id=?").bind(id), db().prepare("DELETE FROM orders WHERE id=?").bind(id)]);
    throw new AppError("Alguma das cartas escolhidas não está mais disponível no cofre. Atualize a página.", 409);
  }
  await prepareShipment(id);
  return { id, status: "aguardando_pagamento" };
}

/** Gives up a shipment whose freight was not paid: the cards go back to the vault. Not possible once a payment was started. */
export async function cancelVaultShipment(participantId: string, orderId: string, now = Date.now()) {
  const open = `EXISTS (SELECT 1 FROM orders o WHERE o.id=? AND o.participant_id=? AND o.status='aguardando_pagamento')
    AND NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id=? AND (p.checkout_url IS NOT NULL OR p.paid_at IS NOT NULL OR p.lease_until>?))
    AND NOT EXISTS (SELECT 1 FROM shipment_jobs j WHERE j.order_id=? AND j.superfrete_id IS NOT NULL)`;
  const guard = [orderId, participantId, orderId, now, orderId];
  const results = await db().batch([
    db().prepare(`UPDATE auction_awards SET order_id=NULL WHERE order_id=? AND ${open}`).bind(orderId, ...guard),
    db().prepare(`DELETE FROM shipment_jobs WHERE order_id=? AND ${open}`).bind(orderId, ...guard),
    db().prepare(`DELETE FROM order_payments WHERE order_id=? AND ${open}`).bind(orderId, ...guard),
    db().prepare(`DELETE FROM orders WHERE id=? AND participant_id=? AND status='aguardando_pagamento'
      AND NOT EXISTS (SELECT 1 FROM order_payments p WHERE p.order_id=orders.id) AND NOT EXISTS (SELECT 1 FROM shipment_jobs j WHERE j.order_id=orders.id)
      AND NOT EXISTS (SELECT 1 FROM auction_awards w WHERE w.order_id=orders.id)`).bind(orderId, participantId),
  ]);
  if (!results[3].meta.changes) throw new AppError("Este envio já tem pagamento iniciado ou confirmado e não pode ser cancelado por aqui. Fale com a equipe pelo WhatsApp.", 409);
}

/** Staff confirms (or undoes) the payment of cards a participant won. Returns how many cards changed. */
export async function setCardsPaid(participantId: string, awardIds: string[], paid: boolean, adminEmail: string, now = Date.now()) {
  const ids = [...new Set(awardIds)];
  if (!ids.length) return 0;
  const marks = ids.map(() => "?").join(",");
  const finished = "auction_id IN (SELECT id FROM auctions WHERE status='finished')";
  const result = paid
    ? await db().prepare(`UPDATE auction_awards SET paid_at=?, paid_by=? WHERE id IN (${marks}) AND participant_id=? AND paid_at IS NULL AND ${finished}`).bind(now, adminEmail, ...ids, participantId).run()
    // A card already in a shipment stays paid: undoing it there would leave an order with unpaid cards.
    : await db().prepare(`UPDATE auction_awards SET paid_at=NULL, paid_by=NULL WHERE id IN (${marks}) AND participant_id=? AND paid_at IS NOT NULL AND order_id IS NULL`).bind(...ids, participantId).run();
  return result.meta.changes;
}
