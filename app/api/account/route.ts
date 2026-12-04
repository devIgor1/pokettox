import { db, failure, json, setting, shippingConfig } from "@/lib/server";
import { renewParticipantSession, requireParticipant, type Participant } from "@/lib/participant-session";
import type { Address } from "@/lib/participant";
import { paymentConfig } from "@/lib/payments";
import { siteData, type SiteEvent } from "@/lib/site";
import { sampleAccount } from "@/lib/sample";
import { participantCards, participantShipments, type VaultCard, type VaultShipment } from "@/lib/vault";

/** Everything the participant's pages show: profile, addresses, cards won (with payment and vault state), shipments and the next events. */
export type Account = {
  participant: Participant; addresses: Address[]; cards: VaultCard[]; shipments: VaultShipment[]; events: SiteEvent[];
  /** How the cards are paid for, and whether freight can be quoted and paid online. */
  config: { shippingReady: boolean; paymentReady: boolean; paymentInstructions: string };
  /** The server's clock when the account was read: what the pages treat as "now" (deadlines). */
  now: number;
  /** True while cards and shipments are examples: the store has no auction result yet (or ?sample=1 asked for them). */
  sample: boolean;
};

export async function GET(req: Request) {
  try {
    const participant = await requireParticipant(req), now = Date.now();
    const forceSample = new URL(req.url).searchParams.get("sample") === "1";
    const [{ results: addresses }, cards, shipments, site, results] = await Promise.all([
      db().prepare(`SELECT id,label,recipient,cep,street,number,complement,district,city,state,is_default
        FROM addresses WHERE participant_id=? ORDER BY is_default DESC, created_at ASC`).bind(participant.id).all<Address>(),
      participantCards(participant.id), participantShipments(participant.id, true), siteData(false, now),
      db().prepare("SELECT 1 AS x FROM auction_awards LIMIT 1").first(),
    ]);
    // Examples never mix with the participant's own cards, and stop for everyone once the store has its first result.
    const sample = !cards.length && (forceSample || !results);
    const account: Account = {
      participant, addresses, ...(sample ? sampleAccount(now) : { cards, shipments }),
      events: site.events.filter(event => event.status !== "finished").slice(0, 3),
      config: { shippingReady: shippingConfig().ready, paymentReady: paymentConfig().ready,
        paymentInstructions: setting("PAYMENT_INSTRUCTIONS") || "A equipe envia a chave PIX e confirma o pagamento pelo WhatsApp." },
      now, sample,
    };
    const response = json(account);
    // Both pages of the account load this, so it is also where the session is kept alive.
    const cookie = await renewParticipantSession(req).catch(() => null);
    if (cookie) response.headers.set("Set-Cookie", cookie);
    return response;
  } catch (error) { return failure(error); }
}
