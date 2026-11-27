// Staff messages to a WhatsApp group: a message is written once and becomes bot_outbox commands
// (origin "message:<id>") when it is sent or scheduled. Shared code, no `next/*` imports.
import { randomBytes, randomUUID } from "node:crypto";
import { database, type Client, type Statement } from "./pg";
import { outboxInsert, pollOptionsError, type ImagePayload, type PollPayload, type TextPayload } from "./bot-shared";

export class MessageError extends Error { constructor(message: string, public status = 400) { super(message); } }
function db(): Client {
  const client = database();
  if (!client) throw new Error("DATABASE_URL is not configured");
  return client;
}
export const CAPTION_MAX = 1000; // longer texts go as their own message, before the images
export type MessagePoll = { name: string; options: string[]; multiple: boolean };
export type MessageRow = {
  id: string; chat_jid: string | null; body: string; mention_all: number; images: string; poll: string | null; poll_id: string | null;
  status: string; send_at: number | null; sent_at: number | null; error: string | null; created_at: number; updated_at: number;
};
const origin = (id: string) => `message:${id}`;

/** Why a message cannot be sent yet, or null when it is ready. */
export function messageProblem(message: { chat_jid: string | null; body: string; images: string[]; poll: MessagePoll | null }) {
  if (!message.chat_jid) return "Escolha o grupo de destino.";
  if (!message.body.trim() && !message.images.length && !message.poll) return "Escreva a mensagem, anexe uma imagem ou adicione uma enquete.";
  return message.poll ? pollOptionsError(message.poll.name, message.poll.options) : null;
}

/**
 * Sends a draft now (sendAt = null) or schedules it. The draft is claimed first, so two clicks (or
 * two tabs) cannot queue the same message twice. Order in the group: text, images, poll.
 */
export async function queueMessage(id: string, sendAt: number | null, now = Date.now()) {
  const claimed = await db().prepare("UPDATE messages SET status=?, send_at=?, error=NULL, updated_at=? WHERE id=? AND status='draft' RETURNING *")
    .bind(sendAt ? "scheduled" : "sending", sendAt, now, id).first<MessageRow>();
  if (!claimed) throw new MessageError("Esta mensagem já foi enviada ou programada.", 409);
  try {
    const images = JSON.parse(claimed.images) as string[], poll = claimed.poll ? JSON.parse(claimed.poll) as MessagePoll : null;
    const problem = messageProblem({ chat_jid: claimed.chat_jid, body: claimed.body, images, poll });
    if (problem) throw new MessageError(problem);
    if (!await db().prepare("SELECT 1 AS x FROM bot_groups WHERE jid=?").bind(claimed.chat_jid).first()) throw new MessageError("O robô não participa desse grupo.");
    const jid = claimed.chat_jid!, mentionAll = claimed.mention_all === 1 || undefined, body = claimed.body.trim();
    const statements: Statement[] = [];
    let afterId: string | undefined, order = now;
    const add = (kind: "text" | "image" | "poll", payload: TextPayload | ImagePayload | PollPayload) => {
      const command = outboxInsert(kind, jid, payload, { sendAfter: sendAt ?? now, afterId, createdAt: order++, origin: origin(id) });
      statements.push(command.statement); afterId = command.id;
    };
    const asCaption = images.length > 0 && body.length <= CAPTION_MAX;
    if (body && !asCaption) add("text", { text: body, mentionAll });
    for (const [i, url] of images.entries()) add("image", i === 0 && asCaption ? { url, caption: body || undefined, mentionAll: body ? mentionAll : undefined } : { url });
    let pollId: string | null = null;
    if (poll) {
      pollId = randomUUID();
      // WhatsApp: 1 = one answer; 0 = as many as the person wants.
      statements.push(db().prepare("INSERT INTO polls (id,chat_jid,name,options,selectable_count,secret,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(pollId, jid, poll.name, JSON.stringify(poll.options), poll.multiple ? 0 : 1, randomBytes(32).toString("base64"), now));
      add("poll", { pollId });
    }
    statements.push(db().prepare("UPDATE messages SET poll_id=? WHERE id=?").bind(pollId, id));
    await db().batch(statements);
  } catch (error) {
    await db().prepare("UPDATE messages SET status='draft', send_at=NULL WHERE id=? AND status IN ('scheduled','sending')").bind(id).run();
    throw error;
  }
}

/** Takes a scheduled message out of the queue. `to` = draft (to edit it) or cancelled. */
export async function unqueueMessage(id: string, to: "draft" | "cancelled", now = Date.now()) {
  const started = await db().prepare("SELECT 1 AS x FROM bot_outbox WHERE origin=? AND status<>'pending' LIMIT 1").bind(origin(id)).first();
  if (started) throw new MessageError("O envio já começou; não dá mais para alterar ou cancelar.", 409);
  const before = await db().prepare("SELECT poll_id FROM messages WHERE id=?").bind(id).first<{ poll_id: string | null }>();
  const results = await db().batch([
    db().prepare("UPDATE messages SET status=?, poll_id=NULL, updated_at=? WHERE id=? AND status='scheduled'").bind(to, now, id),
    // Guarded by the status just set, so nothing is removed if the message was not scheduled anymore.
    db().prepare("DELETE FROM bot_outbox WHERE origin=? AND status='pending' AND EXISTS (SELECT 1 FROM messages WHERE id=? AND status=? AND updated_at=?)").bind(origin(id), id, to, now),
    db().prepare("DELETE FROM polls WHERE id=? AND message_id IS NULL AND EXISTS (SELECT 1 FROM messages WHERE id=? AND status=? AND updated_at=?)").bind(before?.poll_id ?? "", id, to, now),
  ]);
  if (!results[0].meta.changes) throw new MessageError("Esta mensagem não está programada.", 409);
}

/** Tries the failed part of a message again. What was already sent is not sent twice. */
export async function retryMessage(id: string, now = Date.now()) {
  const results = await db().batch([
    db().prepare("UPDATE messages SET status='sending', error=NULL, updated_at=? WHERE id=? AND status='failed'").bind(now, id),
    db().prepare("UPDATE bot_outbox SET status='pending', attempts=0, error=NULL, send_after=?, lease_until=0 WHERE origin=? AND status='failed' AND EXISTS (SELECT 1 FROM messages WHERE id=? AND status='sending' AND updated_at=?)").bind(now, origin(id), id, now),
  ]);
  if (!results[0].meta.changes) throw new MessageError("Só mensagens com falha podem ser tentadas de novo.", 409);
}

/** Brings message statuses up to date with what the worker did in the queue. */
export async function syncMessages(now = Date.now()) {
  const rows = "bot_outbox o WHERE o.origin='message:' || m.id";
  await db().batch([
    db().prepare(`UPDATE messages m SET status='failed', updated_at=?, error=(SELECT o.error FROM ${rows} AND o.status='failed' ORDER BY o.created_at LIMIT 1)
      WHERE m.status IN ('scheduled','sending') AND EXISTS (SELECT 1 FROM ${rows} AND o.status='failed')`).bind(now),
    db().prepare(`UPDATE messages m SET status='sent', error=NULL, updated_at=?, sent_at=(SELECT max(o.sent_at) FROM ${rows})
      WHERE m.status IN ('scheduled','sending') AND EXISTS (SELECT 1 FROM ${rows}) AND NOT EXISTS (SELECT 1 FROM ${rows} AND o.status<>'sent')`).bind(now),
    db().prepare(`UPDATE messages m SET status='sending', updated_at=? WHERE m.status='scheduled' AND EXISTS (SELECT 1 FROM ${rows} AND (o.status IN ('sending','sent') OR o.attempts>0))`).bind(now),
  ]);
}
