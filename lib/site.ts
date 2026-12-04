// Public information of the store: the events calendar and a few real numbers for the home page.
// Only what a visitor may see leaves this file (never bids or people, and of the cards only the first spoiler
// picture, the same teaser the group receives). No `next/*` imports here.
import { database } from "./pg";
import { setting } from "./server";
import { sampleEvents } from "./sample";

/** An auction as shown in the public calendar. */
export type SiteEvent = { id: string; name: string; starts_at: number; ends_at: number | null; cards: number; status: "scheduled" | "running" | "finished";
  /** First spoiler picture of the auction, shown above the event; null when it has none. */
  cover: string | null };
export type SiteNumbers = { auctions: number; cards: number; members: number };
export type SiteData = { events: SiteEvent[]; numbers: SiteNumbers; groupUrl: string | null; sample: boolean;
  /** The moment the statuses were worked out for: what the page should treat as "now". */
  now: number };

/** A slide of the carousel at the top of the home page: the built-in opening block ('intro') or a banner sent by staff. */
export type Slide = { id: string; kind: "intro" | "image"; title: string; image_url: string | null; mobile_image_url: string | null; link_url: string | null };
const INTRO: Slide = { id: "intro", kind: "intro", title: "", image_url: null, mobile_image_url: null, link_url: null };
/** The visible slides, in order. Always at least the opening block, also when the banners cannot be read. */
export async function siteSlides(): Promise<Slide[]> {
  const rows = await database()?.prepare(`SELECT id,kind,title,image_url,mobile_image_url,link_url FROM banners
    WHERE active=1 AND (kind='intro' OR image_url IS NOT NULL) ORDER BY position, created_at`).all<Slide>().catch(() => null);
  return rows?.results.length ? rows.results : [INTRO];
}

/** Invite link of the WhatsApp group (WHATSAPP_GROUP_URL), shown only when it really is a WhatsApp invite. */
export function groupUrl() {
  const value = setting("WHATSAPP_GROUP_URL");
  try { const url = new URL(value); return url.protocol === "https:" && url.hostname === "chat.whatsapp.com" ? url.href : null; } catch { return null; }
}

function firstPicture(spoilers: string) {
  try { const [first] = JSON.parse(spoilers) as unknown[]; return typeof first === "string" && first ? first : null; } catch { return null; }
}

/**
 * Scheduled, running and recent auctions. The status follows the clock, because the stored one is only
 * moved along by the bot or when staff opens the panel. With no auction at all (or `forceSample`),
 * example events come back marked as `sample`. If the database cannot be reached the answer is simply
 * empty, so the page that presents the store still opens.
 */
export async function siteData(forceSample = false, now = Date.now()): Promise<SiteData> {
  const client = database(), empty: SiteNumbers = { auctions: 0, cards: 0, members: 0 };
  if (!client || forceSample) return { events: sampleEvents(now), numbers: empty, groupUrl: groupUrl(), sample: true, now };
  const loaded = await Promise.all([
    client.prepare(`SELECT a.id,a.name,a.starts_at,a.ends_at,a.status,a.spoilers,(SELECT count(*) FROM auction_cards c WHERE c.auction_id=a.id) AS cards
      FROM auctions a WHERE a.status IN ('scheduled','running','finished') AND a.starts_at IS NOT NULL ORDER BY a.starts_at DESC LIMIT 80`)
      .all<{ id: string; name: string; starts_at: number; ends_at: number | null; status: string; cards: number; spoilers: string }>(),
    client.prepare(`SELECT (SELECT count(*) FROM auctions WHERE status='finished') AS auctions, (SELECT count(*) FROM auction_awards) AS cards,
      (SELECT COALESCE(sum(size),0) FROM bot_groups) AS members`).first<SiteNumbers>(),
  ]).catch(() => null);
  if (!loaded) return { events: [], numbers: empty, groupUrl: groupUrl(), sample: false, now };
  const [rows, numbers] = loaded;
  if (!rows.results.length) return { events: sampleEvents(now), numbers: numbers ?? empty, groupUrl: groupUrl(), sample: true, now };
  const events = rows.results.map(({ spoilers, ...a }): SiteEvent => ({
    ...a, cover: firstPicture(spoilers), status: a.status === "finished" || (a.ends_at !== null && a.ends_at <= now) ? "finished" : a.starts_at <= now ? "running" : "scheduled",
  })).reverse();
  return { events, numbers: numbers ?? empty, groupUrl: groupUrl(), sample: false, now };
}
