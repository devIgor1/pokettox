import { db, failure, json, requireStaff } from "@/lib/server";
import { renewSession } from "@/lib/admin-auth";
import { botHealth, getBotStatus } from "@/lib/bot-shared";

const DAY_MS = 24 * 60 * 60_000;

/** What staff should know right now: is the bot up and linked, and did any send fail in the last 24 hours. */
export async function GET(req: Request) {
  try {
    await requireStaff();
    const since = Date.now() - DAY_MS;
    const [health, status, failed] = await Promise.all([
      botHealth(), getBotStatus(),
      db().prepare(`SELECT count(*) FILTER (WHERE origin LIKE 'message:%') AS messages,
          count(*) FILTER (WHERE origin LIKE 'card:%' OR origin LIKE 'auction:%' OR origin LIKE 'results:%') AS auctions, count(*) AS total
        FROM bot_outbox WHERE status='failed' AND created_at>?`).bind(since).first<{ messages: number; auctions: number; total: number }>(),
    ]);
    const response = json({
      // null = the site is not configured to ask the worker (BOT_URL / BOT_SECRET); nothing is claimed then.
      bot: health ? { running: health.running, connected: health.connected, state: status?.state ?? null } : null,
      failed: failed ?? { messages: 0, auctions: 0, total: 0 },
    });
    // Every panel page asks for this, so it is also where the staff session is kept alive.
    const cookie = await renewSession(req).catch(() => null);
    if (cookie) response.headers.set("Set-Cookie", cookie);
    return response;
  } catch (error) { return failure(error); }
}
