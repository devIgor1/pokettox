import { db, failure, json, requireStaff } from "@/lib/server";

/** Finds participants by name, phone or e-mail (to pick the buyer of a card). */
export async function GET(req: Request) {
  try {
    await requireStaff();
    const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
    if (q.length < 2) return json({ participants: [] });
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`, digits = q.replace(/\D/g, "");
    const rows = await db().prepare(`SELECT id,name,phone,email FROM participants
      WHERE name ILIKE ? OR email ILIKE ? OR (? <> '' AND phone LIKE ?) ORDER BY name NULLS LAST, phone LIMIT 20`)
      .bind(like, like, digits, `%${digits}%`).all();
    return json({ participants: rows.results });
  } catch (error) { return failure(error); }
}
