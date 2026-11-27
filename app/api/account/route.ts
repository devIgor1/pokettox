import { db, failure, json } from "@/lib/server";
import { requireParticipant } from "@/lib/participant-session";
import type { Address } from "@/lib/participant";

/** A card the participant won, as shown in their account. */
export type WonCard = { id: string; auction_name: string; ends_at: number | null; name: string; number: string | null; kind: string; condition: string | null; grader: string | null; grade: string | null; amount_cents: number };

export async function GET(req: Request) {
  try {
    const participant = await requireParticipant(req);
    const [{ results: addresses }, { results: awards }] = await Promise.all([
      db().prepare(`SELECT id,label,recipient,cep,street,number,complement,district,city,state,is_default
        FROM addresses WHERE participant_id=? ORDER BY is_default DESC, created_at ASC`).bind(participant.id).all<Address>(),
      // Only finished auctions: nothing is shown as won while bids are still open.
      db().prepare(`SELECT w.id,a.name AS auction_name,a.ends_at,c.name,c.number,c.kind,c.condition,c.grader,c.grade,w.amount_cents
        FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id JOIN auctions a ON a.id=w.auction_id
        WHERE w.participant_id=? AND a.status='finished' ORDER BY a.ends_at DESC, c.position LIMIT 200`).bind(participant.id).all<WonCard>(),
    ]);
    return json({ participant, addresses, awards });
  } catch (error) { return failure(error); }
}
