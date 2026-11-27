import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin } from "@/lib/server";

type Context = { params: Promise<{ id: string }> };

/** One participant: contact, status, staff notes and every card they won. */
export async function GET(_req: Request, context: Context) {
  try {
    await requireStaff();
    const { id } = await context.params;
    const client = await db().prepare("SELECT id,name,phone,pending_phone,email,status,notes,created_at FROM participants WHERE id=?").bind(id).first();
    if (!client) throw new AppError("Cliente não encontrado.", 404);
    const [awards, activity] = await Promise.all([
      db().prepare(`SELECT w.id,w.amount_cents,w.source,a.id AS auction_id,a.name AS auction_name,a.ends_at,c.name,c.number,c.kind,c.condition,c.grader,c.grade
        FROM auction_awards w JOIN auction_cards c ON c.id=w.card_id JOIN auctions a ON a.id=w.auction_id
        WHERE w.participant_id=? ORDER BY a.ends_at DESC, c.position`).bind(id).all(),
      db().prepare(`SELECT count(*) AS votes, count(DISTINCT c.auction_id) AS auctions, max(e.voted_at) AS last_vote_at
        FROM poll_vote_events e LEFT JOIN auction_cards c ON c.poll_id=e.poll_id WHERE e.participant_id=?`).bind(id).first(),
    ]);
    return json({ client, awards: awards.results, activity });
  } catch (error) { return failure(error); }
}

const updateSchema = z.object({ status: z.enum(["active", "blocked"]).optional(), notes: z.string().trim().max(2000, "Observação muito longa.").optional() });

/** Blocks or unblocks a participant (blocked votes never win a card) and saves staff notes. */
export async function POST(req: Request, context: Context) {
  try {
    sameOrigin(req);
    await requireStaff();
    const { id } = await context.params;
    const input = updateSchema.parse(await readBody(req));
    const result = await db().prepare("UPDATE participants SET status=COALESCE(?,status), notes=COALESCE(?,notes), updated_at=? WHERE id=?")
      .bind(input.status ?? null, input.notes ?? null, Date.now(), id).run();
    if (!result.meta.changes) throw new AppError("Cliente não encontrado.", 404);
    return json({ ok: true });
  } catch (error) { return failure(error); }
}
