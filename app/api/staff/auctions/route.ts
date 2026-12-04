import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin, setting } from "@/lib/server";
import { CARD_CONDITIONS, CARD_LANGUAGES, DEFAULT_PAYMENT_DAYS, normalGrade } from "@/lib/auction";
import { settleAuctions } from "@/lib/auction-engine";
import { storedMediaUrl, isVideoUrl } from "@/lib/bot-shared";
import { DEFAULT_END_TIME, spToMs } from "@/lib/time";
import { ownerList } from "../owners/route";

/** Auctions with their totals (newest first), plus the groups the bot is in. Filtering happens in the page. */
export async function GET() {
  try {
    await requireStaff();
    await settleAuctions();
    const [auctions, groups, owners] = await Promise.all([
      db().prepare(`SELECT a.id,a.name,a.status,a.chat_jid,a.starts_at,a.ends_at,a.created_at,a.spoilers,g.subject,
          (SELECT count(*) FROM auction_cards c WHERE c.auction_id=a.id) AS cards,
          (SELECT count(*) FROM auction_awards w WHERE w.auction_id=a.id) AS sold,
          (SELECT COALESCE(sum(w.amount_cents),0) FROM auction_awards w WHERE w.auction_id=a.id) AS total_cents
        FROM auctions a LEFT JOIN bot_groups g ON g.jid=a.chat_jid ORDER BY COALESCE(a.starts_at,a.created_at) DESC, a.created_at DESC LIMIT 300`).all<{ spoilers: string }>(),
      db().prepare("SELECT jid,subject,size FROM bot_groups ORDER BY subject").all(), ownerList(),
    ]);
    // The first spoiler image is the cover of the auction in the list.
    const listed = auctions.results.map(({ spoilers, ...a }) => ({ ...a, cover: (JSON.parse(spoilers) as string[])[0] ?? null }));
    return json({ auctions: listed, groups: groups.results, owners, storage: Boolean(setting("BLOB_READ_WRITE_TOKEN")) });
  } catch (error) { return failure(error); }
}

const text = (max: number) => z.string().trim().max(max, "Campo muito longo.");
const photo = z.string().max(600).refine(storedMediaUrl, "Envie o arquivo de novo.").refine(url => !isVideoUrl(url), "Use uma foto.");
const cents = z.number().int().positive().max(100_000_000).nullable().default(null);
const cardSchema = z.object({
  id: z.string().uuid(), name: text(150).default(""), number: text(40).default(""),
  language: z.string().refine(v => CARD_LANGUAGES.some(([code]) => code === v), "Idioma inválido.").default("PT"),
  kind: z.enum(["raw", "graded"]).default("raw"),
  condition: z.string().refine(v => CARD_CONDITIONS.some(([code]) => code === v), "Condição inválida.").nullable().default(null),
  grader: text(40).nullable().default(null), grade: text(5).nullable().default(null),
  baseCents: cents, startCents: cents, incrementCents: cents,
  frontUrl: photo.nullable().default(null), backUrl: photo.nullable().default(null),
  mediaUrl: z.string().max(600).refine(storedMediaUrl, "Envie o arquivo de novo.").nullable().default(null),
  ownerId: z.string().max(80).nullable().default(null), commissionBps: z.number().int().min(0).max(10_000, "A comissão vai de 0 a 100%.").nullable().default(null),
});
const saveSchema = z.object({
  id: z.string().uuid().optional(), name: text(120).min(1, "Informe o nome do leilão."),
  groupJid: z.string().regex(/^[\d-]+@g\.us$/).nullable().default(null),
  date: z.string().default(""), time: z.string().default(""), endTime: z.string().default(DEFAULT_END_TIME),
  spoilers: z.array(photo).max(10, "No máximo 10 imagens de spoiler.").default([]),
  notifyReminder: z.boolean().default(true), notifyBuyout: z.boolean().default(true), notifyResults: z.boolean().default(true),
  paymentDays: z.number().int().min(1, "O prazo de pagamento é de pelo menos 1 dia.").max(90, "O prazo de pagamento é de no máximo 90 dias.").default(DEFAULT_PAYMENT_DAYS),
  cards: z.array(cardSchema).max(200, "No máximo 200 cartas por leilão.").default([]),
});

/** Creates a draft or saves one (the whole auction at once: general data, spoilers and cards in order). */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const admin = await requireStaff();
    const input = saveSchema.parse(await readBody(req, 512 * 1024));
    const startsAt = input.date && input.time ? spToMs(input.date, input.time) : null;
    if (input.date && input.time && startsAt === null) throw new AppError("Data ou horário de publicação inválido.");
    // Bids close on the publication day, at the chosen time (23:30 unless changed).
    const endsAt = input.date ? spToMs(input.date, input.endTime || DEFAULT_END_TIME) : null;
    if (input.date && endsAt === null) throw new AppError("Horário de encerramento inválido.");
    if (new Set(input.cards.map(c => c.id)).size !== input.cards.length) throw new AppError("Há cartas repetidas. Recarregue a página.");
    const owners = [...new Set(input.cards.map(c => c.ownerId).filter((o): o is string => Boolean(o)))];
    if (owners.length) {
      const known = await db().prepare(`SELECT id FROM card_owners WHERE id IN (${owners.map(() => "?").join(",")})`).bind(...owners).all();
      if (known.results.length !== owners.length) throw new AppError("O dono de alguma carta não existe mais. Recarregue a página e escolha de novo.", 409);
    }
    const id = input.id ?? randomUUID(), now = Date.now();
    if (input.id) {
      const existing = await db().prepare("SELECT status FROM auctions WHERE id=?").bind(id).first<{ status: string }>();
      if (!existing) throw new AppError("Leilão não encontrado.", 404);
      if (existing.status !== "draft") throw new AppError("Só rascunhos podem ser editados. Volte o leilão para rascunho antes de alterar.", 409);
    }
    const notices = [input.notifyReminder, input.notifyBuyout, input.notifyResults].map(on => on ? 1 : 0);
    const draft = "EXISTS (SELECT 1 FROM auctions WHERE id=? AND status='draft')"; // nothing changes if it was scheduled meanwhile
    await db().batch([
      input.id
        ? db().prepare("UPDATE auctions SET name=?, chat_jid=?, starts_at=?, ends_at=?, spoilers=?, notify_reminder=?, notify_buyout=?, notify_results=?, payment_days=?, updated_at=? WHERE id=? AND status='draft'")
          .bind(input.name, input.groupJid, startsAt, endsAt, JSON.stringify(input.spoilers), ...notices, input.paymentDays, now, id)
        : db().prepare("INSERT INTO auctions (id,name,chat_jid,starts_at,ends_at,status,spoilers,notify_reminder,notify_buyout,notify_results,payment_days,created_by,created_at,updated_at) VALUES (?,?,?,?,?,'draft',?,?,?,?,?,?,?,?)")
          .bind(id, input.name, input.groupJid, startsAt, endsAt, JSON.stringify(input.spoilers), ...notices, input.paymentDays, admin.id, now, now),
      db().prepare(`DELETE FROM auction_cards WHERE auction_id=? AND ${draft}`).bind(id, id),
      ...input.cards.map((c, position) => {
        const graded = c.kind === "graded";
        return db().prepare(`INSERT INTO auction_cards (id,auction_id,position,name,number,language,kind,condition,grader,grade,base_cents,start_cents,increment_cents,front_url,back_url,media_url,owner_id,commission_bps,status,created_at,updated_at)
          SELECT ?,?,?::int,?,?,?,?,?,?,?,?::int,?::int,?::int,?,?,?,?,?::int,'pending',?::bigint,?::bigint WHERE ${draft}`)
          .bind(c.id, id, position, c.name, c.number || null, c.language, c.kind,
            graded ? null : c.condition, graded ? c.grader || null : null, graded && c.grade ? normalGrade(c.grade) : null,
            c.baseCents, c.startCents, c.incrementCents, c.frontUrl, c.backUrl, c.mediaUrl, c.ownerId, c.ownerId ? c.commissionBps ?? 0 : 0, now, now, id);
      }),
    ]);
    return json({ ok: true, id }, input.id ? 200 : 201);
  } catch (error) { return failure(error); }
}
