import { db, failure, json, requireStaff } from "@/lib/server";
import { settleAuctions } from "@/lib/auction-engine";
import { TIME_ZONE } from "@/lib/time";

/**
 * Numbers across all finished auctions: totals, revenue by month, most disputed cards and returning buyers.
 * The three lists come capped at LIST_MAX rows; the page shows them a few at a time.
 */
const LIST_MAX = 100;
export async function GET() {
  try {
    await requireStaff();
    await settleAuctions();
    const month = `to_char(to_timestamp(a.ends_at / 1000.0) AT TIME ZONE '${TIME_ZONE}', 'YYYY-MM')`;
    const [totals, months, disputed, buyers, recent] = await Promise.all([
      db().prepare(`SELECT (SELECT count(*) FROM auctions WHERE status='finished') AS auctions,
          (SELECT count(*) FROM auction_cards c JOIN auctions a ON a.id=c.auction_id WHERE a.status='finished' AND c.status IN ('sold','unsold')) AS published,
          count(*) AS sold, COALESCE(sum(w.amount_cents),0) AS total_cents,
          count(DISTINCT COALESCE(w.participant_id, w.voter_jid)) AS buyers
        FROM auction_awards w`).first(),
      db().prepare(`SELECT ${month} AS month, count(DISTINCT a.id) AS auctions, count(w.id) AS sold, COALESCE(sum(w.amount_cents),0) AS total_cents
        FROM auctions a LEFT JOIN auction_awards w ON w.auction_id=a.id WHERE a.status='finished' GROUP BY 1 ORDER BY 1 DESC LIMIT 12`).all(),
      // A bid is a vote with a chosen value, cast before the auction closed, by someone who is not blocked.
      db().prepare(`SELECT c.id,c.name,c.number,a.id AS auction_id,a.name AS auction_name,count(e.id) AS bids,count(DISTINCT e.voter_jid) AS bidders,w.amount_cents
        FROM auction_cards c JOIN auctions a ON a.id=c.auction_id JOIN poll_vote_events e ON e.poll_id=c.poll_id AND e.selected<>'[]' AND e.voted_at<=a.ends_at
            AND NOT EXISTS (SELECT 1 FROM participants pa WHERE pa.id=e.participant_id AND pa.status='blocked')
          LEFT JOIN auction_awards w ON w.card_id=c.id
        WHERE a.status='finished' GROUP BY c.id,c.name,c.number,a.id,a.name,w.amount_cents ORDER BY bids DESC, bidders DESC LIMIT ${LIST_MAX}`).all(),
      db().prepare(`SELECT p.id,p.name,p.phone,count(DISTINCT w.auction_id) AS auctions,count(*) AS cards,sum(w.amount_cents) AS total_cents
        FROM auction_awards w JOIN participants p ON p.id=w.participant_id GROUP BY p.id,p.name,p.phone
        HAVING count(DISTINCT w.auction_id) > 1 ORDER BY auctions DESC, total_cents DESC LIMIT ${LIST_MAX}`).all(),
      db().prepare(`SELECT a.id,a.name,a.ends_at,(SELECT count(*) FROM auction_cards c WHERE c.auction_id=a.id) AS cards,
          (SELECT count(*) FROM auction_awards w WHERE w.auction_id=a.id) AS sold,
          (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w WHERE w.auction_id=a.id) AS total_cents
        FROM auctions a WHERE a.status='finished' ORDER BY a.ends_at DESC LIMIT ${LIST_MAX}`).all(),
    ]);
    return json({ totals, months: months.results.reverse(), disputed: disputed.results, buyers: buyers.results, recent: recent.results });
  } catch (error) { return failure(error); }
}
