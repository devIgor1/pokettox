import { db, failure, json, requireStaff } from "@/lib/server";

/** Participants with what they won so far (biggest buyers first). ?q= filters by name, phone or e-mail. */
export async function GET(req: Request) {
  try {
    await requireStaff();
    const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, digits = q.replace(/\D/g, "");
    const rows = await db().prepare(`SELECT p.id,p.name,p.phone,p.email,p.status,p.created_at,
        (SELECT count(*) FROM auction_awards w WHERE w.participant_id=p.id) AS awards,
        (SELECT count(DISTINCT w.auction_id) FROM auction_awards w WHERE w.participant_id=p.id) AS auctions,
        (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w WHERE w.participant_id=p.id) AS total_cents,
        (SELECT max(e.voted_at) FROM poll_vote_events e WHERE e.participant_id=p.id) AS last_vote_at
      FROM participants p
      WHERE ? = '' OR p.name ILIKE ? OR p.email ILIKE ? OR (? <> '' AND p.phone LIKE ?)
      ORDER BY total_cents DESC, last_vote_at DESC NULLS LAST, p.name NULLS LAST LIMIT 300`)
      .bind(q, like, like, digits, `%${digits}%`).all();
    return json({ clients: rows.results });
  } catch (error) { return failure(error); }
}
