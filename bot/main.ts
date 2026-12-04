// PokéCofre WhatsApp worker. Long-running process (not serverless): keeps the WhatsApp
// connection, publishes what the site queues in bot_outbox and records poll votes.
// Run: npm run bot:build && npm run bot:start   (needs DATABASE_URL and BOT_SECRET)
//
// Database usage is kept to real work so Neon can scale to zero while nothing happens: there is
// no polling or heartbeat. The site wakes the worker over HTTP (POST /wake) after queueing a
// command and checks that it is alive with GET /health; WhatsApp encryption keys live in memory
// and are written back from time to time (see auth-state.ts).
import makeWASocket, {
  BufferJSON, Browsers, DisconnectReason, isJidBroadcast, isJidGroup, isJidNewsletter, isLidUser,
  jidNormalizedUser, normalizeMessageContent, proto, type WAMessage, type WASocket,
} from "baileys";
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import pino from "pino";
import QRCode from "qrcode";
import { announceBuyout, nextAuctionEventAt, settleAuctions } from "../lib/auction-engine";
import { BOT_DEFAULT_PORT, BOT_ID } from "../lib/bot-shared";
import { database, type Client } from "../lib/pg";
import { spParts } from "../lib/time";
import { loadPostgresAuthState, type PostgresAuthState } from "./auth-state";
import { learnLid, phoneOf, resolvePhone } from "./identity";
import { nextDueAt, runOnce, sentMessage, takeLogoutRequests } from "./outbox";
import type { SentMessage, WhatsAppPort } from "./port";
import { handlePrivateText } from "./verify";
import { recordVote } from "./votes";

const logger = pino({ level: process.env.LOG_LEVEL || "warn" });
const SECRET = process.env.BOT_SECRET?.trim() || "";
const MIN_GAP_MS = 2_000, JITTER_MS = 1_500; // pacing between sends (anti-ban)
// Safety net in case a wake-up call was lost. Long, so the database can sleep in between.
// Without BOT_SECRET the site cannot wake the worker, so it falls back to checking often.
const IDLE_CHECK_MS = SECRET ? 60 * 60_000 : 10_000;
const DB_AWAKE_MS = 4 * 60_000; // Neon suspends after 5 min idle: piggyback key writes before that
const KEY_FLUSH_MAX_MS = 30 * 60_000; // longest time key changes stay only in memory
const QR_WINDOW_MS = 10 * 60_000; // stop showing new QR codes if nobody scans (keeps the database idle)
const BANNED = "O WhatsApp bloqueou este número. Conecte o chip reserva lendo o QR code abaixo.";
const UNLINKED = "Número desconectado. Leia o QR code abaixo com o celular do robô (ou com o chip reserva).";
const QR_EXPIRED = "O QR code expirou sem ser lido. Clique em “Gerar novo QR code” para tentar de novo.";

function db(): Client {
  const client = database();
  if (!client) throw new Error("DATABASE_URL is not configured");
  return client;
}
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let dbUsedAt = 0; // last time the worker did real database work (the database is awake for a while after)
const used = () => { dbUsedAt = Date.now(); };

let lastStatus = "";
async function setStatus(fields: { state: string; qr?: string | null; phone?: string | null; lid?: string | null; lastError?: string | null }) {
  const key = JSON.stringify(fields);
  if (key === lastStatus) return; // unchanged: do not wake the database for nothing
  const now = Date.now();
  used();
  await db().prepare(`INSERT INTO bot_status (id,state,qr,phone,lid,last_error,heartbeat_at,updated_at) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT (id) DO UPDATE SET state=excluded.state, qr=excluded.qr,
      phone=COALESCE(excluded.phone, bot_status.phone), lid=COALESCE(excluded.lid, bot_status.lid),
      last_error=excluded.last_error, heartbeat_at=excluded.heartbeat_at, updated_at=excluded.updated_at`)
    .bind(BOT_ID, fields.state, fields.qr ?? null, fields.phone ?? null, fields.lid ?? null, fields.lastError ?? null, now, now).run();
  lastStatus = key;
}

let sock: WASocket | null = null;
let connected = false, stopping = false, restarts = 0, qrSince = 0, state = "starting";
let currentAuth: PostgresAuthState | null = null;
let restartTimer: NodeJS.Timeout | undefined;
let resetReason: string | null = null; // shown above the next QR code
const abandoned = new WeakSet<WASocket>(); // sockets closed on purpose: their "close" is not a failure
const memberCache = new Map<string, { at: number; jids: string[] }>();
const knownLids = new Map<string, string>(); // lid → phone already saved in jid_map
let groupsSnapshot = ""; // last group list written to bot_groups

// ---------- wake-ups ----------
let wakeUp: (() => void) | null = null;
const wake = () => wakeUp?.();
/** Sleeps until `ms` passes or someone calls wake(). */
function nap(ms: number) {
  return new Promise<void>(resolve => {
    const done = () => { clearTimeout(timer); wakeUp = null; resolve(); };
    const timer = setTimeout(done, ms);
    wakeUp = done;
  });
}

function scheduleStart(ms: number) {
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => { start().catch(error => { logger.error({ err: error }, "start failed"); scheduleStart(30_000); }); }, ms);
}

function abandon(s: WASocket | null) {
  if (!s) return;
  abandoned.add(s);
  // A late creds.update would write the old session back after clearing it.
  s.ev.removeAllListeners("creds.update");
  s.ev.removeAllListeners("messages.upsert");
  try { s.end(undefined); } catch { /* already closed */ }
}

/**
 * Forgets the linked number and starts over with a new QR code. Used when WhatsApp unlinks or bans
 * the number, and when the panel asks to switch numbers (which must also work while disconnected).
 */
async function resetSession(reason: string) {
  const s = sock;
  sock = null; connected = false; state = "logged_out";
  clearTimeout(restartTimer);
  abandon(s);
  const auth = currentAuth ?? await loadPostgresAuthState();
  currentAuth = null; // reloaded (empty) by the next start
  await auth.clear();
  resetReason = reason; restarts = 0; qrSince = 0;
  await setStatus({ state: "logged_out", lastError: reason });
  scheduleStart(2_000);
}

function adapter(s: WASocket): WhatsAppPort {
  const done = (m: WAMessage | undefined): SentMessage => {
    if (!m?.key.id) throw new Error("WhatsApp não confirmou o envio.");
    return { id: m.key.id, message: m.message ? JSON.stringify(m.message, BufferJSON.replacer) : undefined };
  };
  return {
    sendText: async (jid, text, mentions) => done(await s.sendMessage(jid, { text, mentions })),
    sendImage: async (jid, url, caption, mentions) => done(await s.sendMessage(jid, { image: { url }, caption, mentions })),
    sendVideo: async (jid, url, caption, mentions) => done(await s.sendMessage(jid, { video: { url }, caption, mentions })),
    sendPoll: async (jid, poll) => ({ ...done(await s.sendMessage(jid, { poll })), creatorJid: jidNormalizedUser(s.user?.id) }),
    groupMembers: async jid => {
      const cached = memberCache.get(jid);
      if (cached && Date.now() - cached.at < 5 * 60_000) return cached.jids;
      const jids = (await s.groupMetadata(jid)).participants.map(p => p.id);
      memberCache.set(jid, { at: Date.now(), jids });
      return jids;
    },
    logout: () => s.logout(),
  };
}

/** Saves lid → phone once per process (the same mapping arrives again on every group sync). */
async function learn(lid: string, phoneOrJid: string) {
  const key = jidNormalizedUser(lid);
  if (knownLids.get(key) === phoneOrJid) return;
  used();
  await learnLid(lid, phoneOrJid);
  knownLids.set(key, phoneOrJid);
}

async function syncGroups(s: WASocket) {
  const groups = Object.values(await s.groupFetchAllParticipating()).sort((a, b) => a.id.localeCompare(b.id));
  const me = [jidNormalizedUser(s.user?.id), s.user?.lid ? jidNormalizedUser(s.user.lid) : ""];
  const now = Date.now();
  const rows = groups.map(g => {
    const self = g.participants.find(p => me.includes(jidNormalizedUser(p.id)) || (p.phoneNumber && me.includes(jidNormalizedUser(p.phoneNumber))));
    memberCache.set(g.id, { at: now, jids: g.participants.map(p => p.id) });
    return [g.id, g.subject || "(sem nome)", g.participants.length, self?.admin ? 1 : 0, g.addressingMode ?? null] as const;
  });
  const snapshot = JSON.stringify(rows);
  if (snapshot !== groupsSnapshot) { // only write when something changed
    used();
    const statements = rows.map(r => db().prepare(`INSERT INTO bot_groups (jid,subject,size,bot_is_admin,addressing_mode,updated_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT (jid) DO UPDATE SET subject=excluded.subject, size=excluded.size, bot_is_admin=excluded.bot_is_admin, addressing_mode=excluded.addressing_mode, updated_at=excluded.updated_at`)
      .bind(...r, now));
    // One row per group and day: the growth chart of the staff home is drawn from these.
    const day = spParts(now).date;
    statements.push(...rows.map(r => db().prepare("INSERT INTO group_sizes (jid,day,size) VALUES (?,?,?) ON CONFLICT (jid,day) DO UPDATE SET size=excluded.size").bind(r[0], day, r[2])));
    if (statements.length) await db().batch(statements);
    await db().prepare("DELETE FROM bot_groups WHERE updated_at<?").bind(now).run(); // groups the bot left
    groupsSnapshot = snapshot;
  }
  for (const g of groups) for (const p of g.participants) {
    const lid = isLidUser(p.id) ? p.id : p.lid;
    if (lid && p.phoneNumber) await learn(lid, p.phoneNumber);
  }
}

async function onMessage(s: WASocket, m: WAMessage) {
  const content = normalizeMessageContent(m.message);
  const chat = m.key.remoteJid;
  if (!content || !chat || isJidBroadcast(chat) || isJidNewsletter(chat)) return;
  const resolver = (lid: string) => s.signalRepository.lidMapping.getPNForLID(lid);
  const update = content.pollUpdateMessage;
  if (update?.vote?.encPayload && update.vote.encIv && update.pollCreationMessageKey?.id && m.key.id) {
    used();
    const voters = isJidGroup(chat) ? [m.key.participant, m.key.participantAlt] : [chat, m.key.remoteJidAlt];
    const result = await recordVote({
      pollMessageId: update.pollCreationMessageKey.id, voteMessageId: m.key.id, voterJids: voters,
      encPayload: update.vote.encPayload, encIv: update.vote.encIv,
      votedAt: Number(update.senderTimestampMs || 0) || Number(m.messageTimestamp || 0) * 1000 || Date.now(),
      pushName: m.pushName,
    }, [s.user?.id, s.user?.lid], resolver);
    if (result === "recorded" && await announceBuyout(update.pollCreationMessageKey.id).catch(error => { logger.error({ err: error }, "buyout notice failed"); return false; })) wake();
    if (result === "undecryptable") logger.warn({ poll: update.pollCreationMessageKey.id }, "vote could not be decrypted");
    return;
  }
  if (m.key.fromMe || isJidGroup(chat)) return; // ordinary group chat never touches the database
  const text = content.conversation || content.extendedTextMessage?.text;
  if (!text) return;
  used();
  const reply = await handlePrivateText(await resolvePhone([chat, m.key.remoteJidAlt], resolver), text);
  if (reply) {
    await sleep(800 + Math.random() * 1200);
    await s.sendMessage(chat, { text: reply }, { quoted: m });
  }
}

async function start() {
  connected = false;
  if (!currentAuth) { used(); currentAuth = await loadPostgresAuthState(); }
  const auth = currentAuth;
  const s = makeWASocket({
    auth: auth.state,
    logger, browser: Browsers.ubuntu("PokéCofre"), markOnlineOnConnect: false, syncFullHistory: false,
    shouldIgnoreJid: jid => isJidBroadcast(jid) || isJidNewsletter(jid),
    getMessage: async key => {
      if (!key.id) return undefined;
      used();
      const stored = await sentMessage(key.id);
      return stored ? proto.Message.fromObject(JSON.parse(stored, BufferJSON.reviver)) : undefined;
    },
  });
  sock = s;
  s.ev.on("creds.update", () => { used(); auth.saveCreds().catch(error => logger.error({ err: error }, "saving credentials failed")); });
  s.ev.on("connection.update", async ({ connection, qr, lastDisconnect }) => {
    try {
      if (abandoned.has(s)) return;
      if (qr) {
        qrSince ||= Date.now();
        if (Date.now() - qrSince > QR_WINDOW_MS) {
          // Nobody scanned: stop generating codes until someone asks for a new one in the panel.
          if (sock === s) sock = null;
          abandon(s); state = "paused";
          await setStatus({ state: "paused", lastError: QR_EXPIRED });
          return;
        }
        state = "qr";
        await setStatus({ state: "qr", qr: await QRCode.toDataURL(qr, { margin: 1, width: 320 }), lastError: resetReason });
      }
      if (connection === "connecting" && restarts === 0 && !qrSince) { state = "connecting"; await setStatus({ state: "connecting" }); }
      if (connection === "open") {
        connected = true; restarts = 0; resetReason = null; qrSince = 0; state = "open";
        await setStatus({ state: "open", phone: phoneOf(s.user?.id), lid: s.user?.lid ? jidNormalizedUser(s.user.lid) : null });
        await syncGroups(s).catch(error => logger.error({ err: error }, "group sync failed"));
        wake(); // send what was queued while disconnected
      }
      if (connection === "close") {
        connected = false;
        // This socket is finished: it must not write session data or handle events anymore.
        s.ev.removeAllListeners("creds.update");
        s.ev.removeAllListeners("messages.upsert");
        if (sock === s) sock = null;
        const code = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
        if (stopping) return;
        if (code === DisconnectReason.loggedOut || code === DisconnectReason.forbidden) {
          // Unlinked on the phone, "Desconectar" in the panel, or banned (403): forget the session
          // and show a new QR, so the same or another number can be linked.
          logger.warn({ code }, "session ended by WhatsApp");
          await resetSession(code === DisconnectReason.forbidden ? BANNED : UNLINKED);
          return;
        }
        if (code !== DisconnectReason.restartRequired && !qrSince) { // 515 = normal step right after pairing
          state = "closed";
          await setStatus({ state: "closed", lastError: lastDisconnect?.error?.message?.slice(0, 300) ?? null });
        }
        // Another instance took over the session (e.g. during a redeploy): give it room.
        const base = code === DisconnectReason.connectionReplaced ? 30_000 : 0;
        scheduleStart(code === DisconnectReason.restartRequired || qrSince ? 1_000 : Math.max(base, Math.min(5 * 60_000, 2_000 * 2 ** restarts++)));
      }
    } catch (error) { logger.error({ err: error }, "connection update handling failed"); }
  });
  s.ev.on("messages.upsert", async ({ messages }) => {
    for (const m of messages) await onMessage(s, m).catch(error => logger.error({ err: error, id: m.key.id }, "message handling failed"));
  });
  s.ev.on("lid-mapping.update", ({ lid, pn }) => { learn(lid, pn).catch(error => logger.error({ err: error }, "lid mapping failed")); });
  let pendingSync: NodeJS.Timeout | undefined;
  const scheduleSync = () => { clearTimeout(pendingSync); pendingSync = setTimeout(() => syncGroups(s).catch(error => logger.error({ err: error }, "group sync failed")), 5_000); };
  s.ev.on("groups.upsert", scheduleSync);
  s.ev.on("groups.update", scheduleSync);
  s.ev.on("group-participants.update", ({ id }) => { memberCache.delete(id); scheduleSync(); });
}

/** Sends due commands, then sleeps until the next scheduled one, the next auction start or end, or a wake-up call. */
async function outboxLoop() {
  while (!stopping) {
    let next = IDLE_CHECK_MS;
    try {
      if (connected && sock) {
        used();
        while (!stopping && connected && sock && await runOnce(adapter(sock))) await sleep(MIN_GAP_MS + Math.random() * JITTER_MS);
        const due = await nextDueAt();
        if (due !== null) next = Math.max(1_000, Math.min(IDLE_CHECK_MS, due - Date.now()));
      } else {
        // Disconnected (banned, unlinked, QR expired): only "switch number" can run. Messages wait
        // for the reconnection, which wakes this loop.
        used();
        if (await takeLogoutRequests()) await resetSession(UNLINKED);
      }
      // Auctions follow the clock even while WhatsApp is disconnected: they start, and close at the end time.
      await settleAuctions();
      const auctionDue = await nextAuctionEventAt();
      if (auctionDue !== null) next = Math.max(1_000, Math.min(next, auctionDue - Date.now()));
    } catch (error) {
      logger.error({ err: error }, "outbox failed");
      next = 30_000;
    }
    await nap(next);
  }
}

/** Writes WhatsApp key changes while the database is awake anyway, or after KEY_FLUSH_MAX_MS. */
async function flushKeysIfDue(force = false) {
  const auth = currentAuth, since = auth?.pendingSince();
  if (!auth || !since) return;
  const now = Date.now();
  if (force || now - dbUsedAt < DB_AWAKE_MS || now - since > KEY_FLUSH_MAX_MS) await auth.flush();
}

// ---------- HTTP (site → worker) ----------
const digest = (value: string) => createHash("sha256").update(value).digest();
function authorized(req: IncomingMessage) {
  const given = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1] || "";
  return Boolean(SECRET) && timingSafeEqual(digest(given), digest(SECRET));
}
function startHttp() {
  const port = Number(process.env.PORT) || BOT_DEFAULT_PORT;
  createServer((req, res) => {
    const reply = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
    if (!authorized(req)) return reply(401, { error: "unauthorized" });
    if (req.method === "POST" && req.url === "/wake") { wake(); return reply(202, { ok: true }); }
    if (req.method === "GET" && req.url === "/health") return reply(200, { ok: true, connected, state });
    reply(404, { error: "not found" });
  }).on("error", error => { logger.fatal({ err: error, port }, "http server failed (is another copy of the bot running?)"); process.exit(1); })
    .listen(port, () => logger.info({ port }, "http listening"));
}

async function main() {
  if (!database()) throw new Error("DATABASE_URL is not configured");
  if (!SECRET) logger.warn("BOT_SECRET is not set: the site cannot wake the worker, so it checks the queue every 10 s (the database never sleeps)");
  startHttp();
  await setStatus({ state: "starting" });
  await start();
  setInterval(() => { flushKeysIfDue().catch(error => logger.error({ err: error }, "saving keys failed")); }, 60_000);
  setInterval(() => { if (connected && sock) syncGroups(sock).catch(error => logger.error({ err: error }, "group sync failed")); }, 10 * 60_000);
  void outboxLoop();
  const stop = async () => {
    stopping = true;
    try {
      await flushKeysIfDue(true);
      await setStatus({ state: "closed", lastError: "Robô reiniciando." });
    } catch (error) { logger.error({ err: error }, "shutdown failed"); }
    finally { sock?.end(undefined); process.exit(0); }
  };
  process.once("SIGTERM", stop); process.once("SIGINT", stop);
}
main().catch(error => { logger.fatal({ err: error }, "bot failed to start"); process.exit(1); });
