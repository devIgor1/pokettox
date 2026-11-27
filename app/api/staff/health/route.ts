import { db, failure, json, requireStaff } from "@/lib/server";
import { botHealth, getBotStatus } from "@/lib/bot-shared";

const DAY_MS = 24 * 60 * 60_000;

/** What staff should know right now: is the bot up and linked, and did any send fail in the last 24 hours. */
export async function GET() {
  try {
    await requireStaff();
    const since = Date.now() - DAY_MS;
    const [health, status, failed] = await Promise.all([
      botHealth(), getBotStatus(),
      db().prepare(`SELECT count(*) FILTER (WHERE origin LIKE 'message:%') AS messages,
          count(*) FILTER (WHERE origin LIKE 'card:%' OR origin LIKE 'auction:%' OR origin LIKE 'results:%') AS auctions, count(*) AS total
        FROM bot_outbox WHERE status='failed' AND created_at>?`).bind(since).first<{ messages: number; auctions: number; total: number }>(),
    ]);
    return json({
      // null = the site is not configured to ask the worker (BOT_URL / BOT_SECRET); nothing is claimed then.
      bot: health ? { running: health.running, connected: health.connected, state: status?.state ?? null } : null,
      failed: failed ?? { messages: 0, auctions: 0, total: 0 },
    });
  } catch (error) { return failure(error); }
}
