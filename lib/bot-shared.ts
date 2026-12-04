// Shared by the site (Next) and the bot worker (bot/). No `next/*` imports here.
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { database, type Client } from "./pg";

export const BOT_ID = "main";
export const POLL_MAX_OPTIONS = 12; // WhatsApp limit
export const VERIFICATION_MINUTES = 30;
export const VERIFICATION_MAX_ATTEMPTS = 5;
/** Local default for the worker's HTTP port (wake-up and health). */
export const BOT_DEFAULT_PORT = 8787;

/** Card photos and videos, auction spoilers and message images live under these storage folders. */
export const MEDIA_FOLDERS = ["cartas", "leiloes", "mensagens", "banners"] as const;
export type OutboxKind = "text" | "image" | "poll" | "logout";
/** `mentions` are the jids named in the text as @number; `mentionAll` names everyone in the group instead. */
export type TextPayload = { text: string; mentionAll?: boolean; mentions?: string[] };
export type ImagePayload = { url: string; caption?: string; mentionAll?: boolean; video?: boolean };
/** A card as published in the group: photos (front, back), optional extra media, then the poll. */
export type CardInput = { caption?: string; front: string; back?: string; media?: { url: string; video: boolean }; pollName: string; pollOptions: string[] };
export const MEDIA_MAX_BYTES = 16 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MEDIA_TYPES = [...PHOTO_TYPES, "video/mp4"];
/** Only files uploaded to our own storage (Vercel Blob) may be sent: the worker downloads these URLs. */
export function storedMediaUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com") && /[.](jpe?g|png|webp|mp4)$/i.test(url.pathname);
  } catch { return false; }
}
export const isVideoUrl = (value: string) => /[.]mp4$/i.test(new URL(value).pathname);
export type PollPayload = { pollId: string };
export type OutboxRow = {
  id: string; kind: OutboxKind; chat_jid: string | null; payload: string; status: string;
  attempts: number; send_after: number; message_id: string | null; error: string | null; created_at: number; sent_at: number | null;
};
export type BotStatus = {
  state: string; qr: string | null; phone: string | null; lid: string | null; last_error: string | null;
  heartbeat_at: number; updated_at: number;
};

function client(): Client {
  const c = database();
  if (!c) throw new Error("DATABASE_URL is not configured");
  return c;
}
export const sha256 = (value: string | Uint8Array) => createHash("sha256").update(value).digest();
export const codeHash = (code: string) => sha256(`pokecofre-phone:${code}`).toString("hex");
/** Phone digits (5511999990000) → WhatsApp user jid. */
export const phoneJid = (phone: string) => `${phone}@s.whatsapp.net`;

export type EnqueueOptions = { sendAfter?: number; dedupeKey?: string; afterId?: string; createdAt?: number; origin?: string };
/** One outbox command as a statement, so callers can put several in the same transaction. */
export function outboxInsert(kind: OutboxKind, chatJid: string | null, payload: unknown, options: EnqueueOptions = {}) {
  const id = randomUUID(), now = options.createdAt ?? Date.now();
  return {
    id,
    statement: client().prepare(`INSERT INTO bot_outbox (id,kind,chat_jid,payload,dedupe_key,send_after,status,attempts,lease_until,after_id,origin,created_at)
      VALUES (?,?,?,?,?,?,'pending',0,0,?,?,?) ON CONFLICT (dedupe_key) DO NOTHING`)
      .bind(id, kind, chatJid, JSON.stringify(payload), options.dedupeKey ?? null, options.sendAfter ?? now, options.afterId ?? null, options.origin ?? null, now),
  };
}
export async function enqueueText(chatJid: string, payload: TextPayload, options?: EnqueueOptions) {
  const { id, statement } = outboxInsert("text", chatJid, payload, options);
  await statement.run(); return id;
}
export async function enqueueImage(chatJid: string, payload: ImagePayload, options?: EnqueueOptions) {
  const { id, statement } = outboxInsert("image", chatJid, payload, options);
  await statement.run(); return id;
}
export async function enqueueLogout() {
  const { id, statement } = outboxInsert("logout", null, {});
  await statement.run(); return id;
}

/** Validates poll options: 2–12 distinct, non-empty texts (WhatsApp rejects duplicates). */
export function pollOptionsError(name: string, options: string[]) {
  if (!name.trim() || name.length > 255) return "Informe o título da enquete (até 255 caracteres).";
  if (options.length < 2 || options.length > POLL_MAX_OPTIONS) return `A enquete precisa de 2 a ${POLL_MAX_OPTIONS} opções.`;
  if (options.some(o => !o.trim() || o.length > 100)) return "Cada opção precisa ter de 1 a 100 caracteres.";
  if (new Set(options).size !== options.length) return "As opções da enquete não podem se repetir.";
  return null;
}
/** Creates the poll row (with its secret) and the outbox command in one transaction. */
export async function enqueuePoll(chatJid: string, name: string, options: string[], extra: EnqueueOptions & { selectableCount?: number } = {}) {
  const error = pollOptionsError(name, options);
  if (error) throw new Error(error);
  const pollId = randomUUID(), now = Date.now();
  const command = outboxInsert("poll", chatJid, { pollId } satisfies PollPayload, extra);
  await client().batch([
    client().prepare("INSERT INTO polls (id,chat_jid,name,options,selectable_count,secret,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(pollId, chatJid, name, JSON.stringify(options), extra.selectableCount ?? 1, randomBytes(32).toString("base64"), now),
    command.statement,
  ]);
  return { pollId, outboxId: command.id };
}

/**
 * Queues a card: front photo (with the description), back photo, optional extra media and the poll,
 * all in one transaction. Each message waits for the previous one, so the order in the group is kept
 * even when a send has to be retried.
 */
export async function enqueueCard(chatJid: string, card: CardInput, extra: { sendAfter?: number } = {}) {
  const { statements, pollId, outboxIds } = cardStatements(chatJid, card, extra);
  await client().batch(statements);
  return { pollId, outboxIds };
}
/** The statements of enqueueCard, for callers that queue several cards in one transaction (an auction). */
export function cardStatements(chatJid: string, card: CardInput, extra: { sendAfter?: number; createdAt?: number; origin?: string } = {}) {
  const error = pollOptionsError(card.pollName, card.pollOptions);
  if (error) throw new Error(error);
  const now = extra.createdAt ?? Date.now(), sendAfter = extra.sendAfter ?? now, origin = extra.origin;
  const media: ImagePayload[] = [{ url: card.front, caption: card.caption || undefined }];
  if (card.back) media.push({ url: card.back, caption: "Verso" });
  if (card.media) media.push({ url: card.media.url, video: card.media.video || undefined });
  const statements = [], outboxIds: string[] = [];
  let afterId: string | undefined;
  for (const [i, payload] of media.entries()) {
    const command = outboxInsert("image", chatJid, payload, { sendAfter, afterId, origin, createdAt: now + i });
    statements.push(command.statement); outboxIds.push(command.id); afterId = command.id;
  }
  const pollId = randomUUID();
  const poll = outboxInsert("poll", chatJid, { pollId } satisfies PollPayload, { sendAfter, afterId, origin, createdAt: now + media.length });
  statements.push(
    client().prepare("INSERT INTO polls (id,chat_jid,name,options,selectable_count,secret,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(pollId, chatJid, card.pollName, JSON.stringify(card.pollOptions), 1, randomBytes(32).toString("base64"), now),
    poll.statement,
  );
  outboxIds.push(poll.id);
  return { statements, pollId, outboxIds };
}

export async function getBotStatus() {
  return client().prepare("SELECT state,qr,phone,lid,last_error,heartbeat_at,updated_at FROM bot_status WHERE id=?").bind(BOT_ID).first<BotStatus>();
}
// The worker does not poll the database (so Neon can scale to zero when nothing happens):
// the site calls it over HTTP to deliver queued commands now and to check that it is alive.
function botEndpoint() {
  const url = process.env.BOT_URL?.trim() || (process.env.NODE_ENV === "production" ? "" : `http://localhost:${BOT_DEFAULT_PORT}`);
  const secret = process.env.BOT_SECRET?.trim() || "";
  return url && secret ? { url: url.replace(/\/+$/, ""), secret } : null;
}
/** Asks the worker to process the queue now. Never fails: the worker also checks on its own. */
export async function wakeBot() {
  const bot = botEndpoint();
  if (!bot) return;
  try { await fetch(`${bot.url}/wake`, { method: "POST", headers: { authorization: `Bearer ${bot.secret}` }, signal: AbortSignal.timeout(2500) }); }
  catch { /* worker offline: the command stays queued */ }
}
/**
 * Asks the worker how it is. running = the process answered; connected = it is also linked to WhatsApp
 * (a running worker waiting for the QR code is running but not connected). null = BOT_URL/BOT_SECRET not configured.
 */
export async function botHealth(): Promise<{ running: boolean; connected: boolean } | null> {
  const bot = botEndpoint();
  if (!bot) return null;
  try {
    const response = await fetch(`${bot.url}/health`, { headers: { authorization: `Bearer ${bot.secret}` }, signal: AbortSignal.timeout(2500), cache: "no-store" });
    if (!response.ok) return { running: false, connected: false };
    return { running: true, connected: (await response.json() as { connected?: boolean }).connected === true };
  } catch { return { running: false, connected: false }; }
}

/** Starts (or restarts) a WhatsApp confirmation; returns the plain code to show to the participant. */
export async function startPhoneVerification(participantId: string, phone: string) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0"), now = Date.now();
  await client().prepare(`INSERT INTO phone_verifications (participant_id,phone,code_hash,attempts,expires_at,created_at) VALUES (?,?,?,0,?,?)
    ON CONFLICT (participant_id) DO UPDATE SET phone=excluded.phone, code_hash=excluded.code_hash, attempts=0, expires_at=excluded.expires_at, created_at=excluded.created_at`)
    .bind(participantId, phone, codeHash(code), now + VERIFICATION_MINUTES * 60_000, now).run();
  return code;
}
export const verificationMessage = (code: string) => `Meu código Pokéttox é ${code}`;
