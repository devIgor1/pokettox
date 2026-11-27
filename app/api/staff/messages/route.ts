import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, db, failure, json, readBody, requireStaff, sameOrigin, setting } from "@/lib/server";
import { POLL_MAX_OPTIONS, isVideoUrl, storedMediaUrl, wakeBot } from "@/lib/bot-shared";
import { MessageError, messageProblem, queueMessage, syncMessages, unqueueMessage, type MessageRow } from "@/lib/messages";
import { spToMs } from "@/lib/time";

/** Messages (newest first) with the group name, plus the groups the bot is in. */
export async function GET() {
  try {
    await requireStaff();
    await syncMessages();
    const [messages, groups, auctions] = await Promise.all([
      db().prepare(`SELECT m.id,m.chat_jid,m.body,m.mention_all,m.images,m.poll,m.status,m.send_at,m.sent_at,m.error,m.created_at,m.updated_at,g.subject
        FROM messages m LEFT JOIN bot_groups g ON g.jid=m.chat_jid ORDER BY COALESCE(m.sent_at,m.send_at,m.updated_at) DESC LIMIT 300`).all<MessageRow & { subject: string | null }>(),
      db().prepare("SELECT jid,subject,size FROM bot_groups ORDER BY subject").all(),
      // Auctions still ahead that have spoiler images: a spoiler message can be written from them.
      db().prepare("SELECT id,name,status,chat_jid,starts_at,ends_at,spoilers FROM auctions WHERE status IN ('draft','scheduled','running') AND spoilers<>'[]' ORDER BY COALESCE(starts_at,created_at) LIMIT 50")
        .all<{ id: string; name: string; status: string; chat_jid: string | null; starts_at: number | null; ends_at: number | null; spoilers: string }>(),
    ]);
    return json({
      auctions: auctions.results.map(a => ({ ...a, spoilers: JSON.parse(a.spoilers) })),
      messages: messages.results.map(m => ({ ...m, images: JSON.parse(m.images), poll: m.poll ? JSON.parse(m.poll) : null })),
      groups: groups.results, storage: Boolean(setting("BLOB_READ_WRITE_TOKEN")),
    });
  } catch (error) { return failure(error); }
}

const image = z.string().max(600).refine(storedMediaUrl, "Envie a imagem de novo.").refine(url => !isVideoUrl(url), "Anexe apenas imagens.");
const saveSchema = z.object({
  id: z.string().uuid().optional(), intent: z.enum(["draft", "send", "schedule", "template"]),
  groupJid: z.string().regex(/^[\d-]+@g\.us$/).nullable().default(null),
  body: z.string().max(4000, "Mensagem muito longa (até 4.000 caracteres).").default(""),
  mentionAll: z.boolean().default(false),
  images: z.array(image).max(10, "No máximo 10 imagens.").default([]),
  poll: z.object({
    name: z.string().trim().max(255), options: z.array(z.string().trim().max(100)).max(POLL_MAX_OPTIONS), multiple: z.boolean().default(false),
  }).nullable().default(null),
  date: z.string().default(""), time: z.string().default(""),
});

/** Saves a message as a draft, sends it now or schedules it. Scheduled messages can be saved again (they are re-queued). */
export async function POST(req: Request) {
  try {
    sameOrigin(req);
    const admin = await requireStaff();
    const input = saveSchema.parse(await readBody(req, 64 * 1024));
    const now = Date.now(), id = input.id ?? randomUUID();
    const poll = input.poll ? { ...input.poll, options: input.poll.options.filter(Boolean) } : null;
    let sendAt: number | null = null;
    if (input.intent === "send" || input.intent === "schedule") {
      const problem = messageProblem({ chat_jid: input.groupJid, body: input.body, images: input.images, poll });
      if (problem) throw new AppError(problem);
    }
    if (input.intent === "schedule") {
      sendAt = spToMs(input.date, input.time);
      if (sendAt === null) throw new AppError("Informe a data e o horário do envio.");
      if (sendAt <= now) throw new AppError("Escolha um horário no futuro, ou use Enviar agora.");
    }
    if (input.intent === "template") {
      // A template is a message kept to be reused: it is never queued, only copied into new messages.
      const values = [input.groupJid, input.body, input.mentionAll ? 1 : 0, JSON.stringify(input.images), poll ? JSON.stringify(poll) : null];
      const saved = input.id
        ? await db().prepare("UPDATE messages SET chat_jid=?, body=?, mention_all=?, images=?, poll=?, updated_at=? WHERE id=? AND status='template'").bind(...values, now, id).run()
        : await db().prepare("INSERT INTO messages (id,chat_jid,body,mention_all,images,poll,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,'template',?,?,?)").bind(id, ...values, admin.id, now, now).run();
      if (!saved.meta.changes) throw new AppError("Modelo não encontrado.", 404);
      return json({ ok: true, id }, input.id ? 200 : 201);
    }
    try {
      if (input.id) {
        const existing = await db().prepare("SELECT status FROM messages WHERE id=?").bind(id).first<{ status: string }>();
        if (!existing) throw new AppError("Mensagem não encontrada.", 404);
        if (existing.status === "scheduled") await unqueueMessage(id, "draft", now);
        else if (existing.status !== "draft") throw new AppError("Esta mensagem já foi enviada e não pode mais ser alterada.", 409);
        const saved = await db().prepare("UPDATE messages SET chat_jid=?, body=?, mention_all=?, images=?, poll=?, send_at=NULL, updated_at=? WHERE id=? AND status='draft'")
          .bind(input.groupJid, input.body, input.mentionAll ? 1 : 0, JSON.stringify(input.images), poll ? JSON.stringify(poll) : null, now, id).run();
        if (!saved.meta.changes) throw new AppError("Esta mensagem já foi enviada e não pode mais ser alterada.", 409);
      } else {
        await db().prepare("INSERT INTO messages (id,chat_jid,body,mention_all,images,poll,status,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,'draft',?,?,?)")
          .bind(id, input.groupJid, input.body, input.mentionAll ? 1 : 0, JSON.stringify(input.images), poll ? JSON.stringify(poll) : null, admin.id, now, now).run();
      }
      if (input.intent !== "draft") { await queueMessage(id, sendAt, now); await wakeBot(); }
    } catch (error) {
      if (error instanceof MessageError) throw new AppError(error.message, error.status);
      throw error;
    }
    return json({ ok: true, id }, input.id ? 200 : 201);
  } catch (error) { return failure(error); }
}
