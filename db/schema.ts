import { pgTable, text, integer, bigint, index, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// Timestamps are Unix milliseconds (Date.now()), so they need BIGINT.
const ms = (name: string) => bigint(name, { mode: "number" });

export const quotes = pgTable("quotes", {
  id:text("id").primaryKey(), owner:text("owner").notNull(), cep:text("cep").notNull(),
  service:text("service").notNull(), days:integer("days"), baseCents:integer("base_cents").notNull(),
  insuranceCents:integer("insurance_cents").notNull(), totalCents:integer("total_cents").notNull(),
  declaredCents:integer("declared_cents").notNull(), expiresAt:ms("expires_at").notNull(),
});
export const orders = pgTable("orders", {
  id:text("id").primaryKey(), idempotencyKey:text("idempotency_key").notNull().unique(),
  fingerprint:text("fingerprint").notNull(), customer:text("customer").notNull(), mode:text("mode").notNull(),
  service:text("service"), quoteId:text("quote_id").unique(), totalCents:integer("total_cents"),
  status:text("status").notNull(), createdAt:ms("created_at").notNull(),
  paidAt:ms("paid_at"), paidBy:text("paid_by"),
  // Set when a participant asked, from their vault, for cards they won to be shipped (see auction_awards.order_id).
  participantId:text("participant_id").references(() => participants.id),
}, table => [index("orders_status_created").on(table.status,table.createdAt), index("orders_participant").on(table.participantId)]);
export const requestLimits = pgTable("request_limits", { key:text("key").primaryKey(), count:integer("count").notNull(), expiresAt:ms("expires_at").notNull() });

export const orderPayments = pgTable("order_payments", {
  orderId: text("order_id").primaryKey().references(() => orders.id),
  reference: text("reference").notNull().unique(), handle: text("handle").notNull(),
  amountCents: integer("amount_cents").notNull(), checkoutUrl: text("checkout_url"),
  leaseUntil: ms("lease_until").notNull().default(0),
  transactionNsu: text("transaction_nsu").unique(), invoiceSlug: text("invoice_slug"),
  captureMethod: text("capture_method"), paidAt: ms("paid_at"),
  createdAt: ms("created_at").notNull(),
});

export const shipmentJobs = pgTable("shipment_jobs", {
  orderId: text("order_id").primaryKey().references(() => orders.id),
  requestJson: text("request_json").notNull(), maxCents: integer("max_cents").notNull(),
  status: text("status").notNull().default("waiting_payment"),
  superfreteId: text("superfrete_id").unique(), tracking: text("tracking"), printUrl: text("print_url"),
  error: text("error"), leaseUntil: ms("lease_until").notNull().default(0),
  updatedAt: ms("updated_at").notNull(),
});

export const adminAccounts = pgTable("admin_accounts", {
  id: text("id").primaryKey(), email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(), recoveryHash: text("recovery_hash").notNull(),
  active: integer("active").notNull().default(1), version: integer("version").notNull().default(1),
  createdAt: ms("created_at").notNull(),
});
export const adminSessions = pgTable("admin_sessions", {
  tokenHash: text("token_hash").primaryKey(), adminId: text("admin_id").notNull().references(() => adminAccounts.id),
  version: integer("version").notNull(), expiresAt: ms("expires_at").notNull(),
}, table => [index("admin_sessions_expiry").on(table.expiresAt)]);

// ---- Participants (group members / buyers) ----
// A participant may exist before having a site account: the bot creates one from the
// WhatsApp number on the first vote. Email/password are filled when the person signs up.
export const participants = pgTable("participants", {
  id: text("id").primaryKey(),
  email: text("email").unique(), passwordHash: text("password_hash"),
  name: text("name"), cpf: text("cpf"),
  // Verified WhatsApp number (digits with country code, e.g. 5511999990000). Set only after
  // the bot confirms ownership; until then the informed number stays in pending_phone.
  phone: text("phone").unique(), pendingPhone: text("pending_phone"),
  status: text("status").notNull().default("active"), // active | blocked
  notes: text("notes"),
  version: integer("version").notNull().default(1),
  termsAcceptedAt: ms("terms_accepted_at"),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
});
export const participantSessions = pgTable("participant_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  participantId: text("participant_id").notNull().references(() => participants.id),
  version: integer("version").notNull(), expiresAt: ms("expires_at").notNull(),
}, table => [index("participant_sessions_expiry").on(table.expiresAt), index("participant_sessions_participant").on(table.participantId)]);
export const addresses = pgTable("addresses", {
  id: text("id").primaryKey(),
  participantId: text("participant_id").notNull().references(() => participants.id),
  label: text("label").notNull(), recipient: text("recipient").notNull(),
  cep: text("cep").notNull(), street: text("street").notNull(), number: text("number").notNull(),
  complement: text("complement").notNull().default(""), district: text("district").notNull(),
  city: text("city").notNull(), state: text("state").notNull(),
  isDefault: integer("is_default").notNull().default(0),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [
  index("addresses_participant").on(table.participantId),
  uniqueIndex("addresses_one_default").on(table.participantId).where(sql`${table.isDefault} = 1`),
]);

// ---- WhatsApp bot (worker in bot/) ----
// Baileys session (creds + signal keys), serialized with BufferJSON. Lets the worker restart
// or redeploy without pairing the number again.
export const botAuth = pgTable("bot_auth", { key: text("key").primaryKey(), value: text("value").notNull() });
// Single row (id 'main') written by the worker and read by the staff panel.
export const botStatus = pgTable("bot_status", {
  id: text("id").primaryKey(),
  state: text("state").notNull(), // starting | qr | connecting | open | closed | logged_out
  qr: text("qr"), // data: URL of the pairing QR code while state = qr
  phone: text("phone"), lid: text("lid"), lastError: text("last_error"),
  heartbeatAt: ms("heartbeat_at").notNull(), updatedAt: ms("updated_at").notNull(),
});
export const botGroups = pgTable("bot_groups", {
  jid: text("jid").primaryKey(), subject: text("subject").notNull(), size: integer("size").notNull(),
  botIsAdmin: integer("bot_is_admin").notNull().default(0), addressingMode: text("addressing_mode"),
  updatedAt: ms("updated_at").notNull(),
});
// Members of each group, one row per São Paulo day in which the count was seen: the growth chart of the staff home.
export const groupSizes = pgTable("group_sizes", {
  jid: text("jid").notNull(), day: text("day").notNull(), size: integer("size").notNull(),
}, table => [primaryKey({ columns: [table.jid, table.day] })]);
// WhatsApp hides phone numbers behind LIDs in many groups; this maps them back (lid jid → phone digits).
export const jidMap = pgTable("jid_map", { lid: text("lid").primaryKey(), phone: text("phone").notNull(), updatedAt: ms("updated_at").notNull() });
// Commands from the site to the worker (send text/image/poll, logout). Leased like shipment_jobs.
export const botOutbox = pgTable("bot_outbox", {
  id: text("id").primaryKey(), kind: text("kind").notNull(), chatJid: text("chat_jid"),
  payload: text("payload").notNull(), dedupeKey: text("dedupe_key").unique(),
  sendAfter: ms("send_after").notNull(), status: text("status").notNull().default("pending"), // pending | sending | sent | failed
  attempts: integer("attempts").notNull().default(0), leaseUntil: ms("lease_until").notNull().default(0),
  messageId: text("message_id"), error: text("error"),
  // The sent message (proto JSON) so the worker can answer WhatsApp re-send requests (getMessage).
  sentMessage: text("sent_message"),
  // Keeps a sequence in order (card photos, then its poll): this command waits until that one is sent.
  afterId: text("after_id"),
  // What queued this command: "message:<id>" or "card:<id>". Lets the panel show, cancel and retry it.
  origin: text("origin"),
  createdAt: ms("created_at").notNull(), sentAt: ms("sent_at"),
}, table => [index("bot_outbox_due").on(table.status, table.sendAfter), index("bot_outbox_origin").on(table.origin)]);
// Polls the bot created. The secret is generated here (not by Baileys) so votes can always be decrypted.
export const polls = pgTable("polls", {
  id: text("id").primaryKey(), chatJid: text("chat_jid").notNull(), name: text("name").notNull(),
  options: text("options").notNull(), // JSON array of option texts
  selectableCount: integer("selectable_count").notNull().default(1),
  secret: text("secret").notNull(), // base64, 32 bytes
  messageId: text("message_id").unique(), creatorJid: text("creator_jid"),
  createdAt: ms("created_at").notNull(), sentAt: ms("sent_at"), closedAt: ms("closed_at"),
});
// Append-only log of every vote change (an empty selection = vote removed). Proof for disputes.
export const pollVoteEvents = pgTable("poll_vote_events", {
  id: text("id").primaryKey(), pollId: text("poll_id").notNull().references(() => polls.id),
  voteMessageId: text("vote_message_id").notNull(), voterJid: text("voter_jid").notNull(),
  voterPhone: text("voter_phone"), participantId: text("participant_id").references(() => participants.id),
  selected: text("selected").notNull(), // JSON array of option texts
  votedAt: ms("voted_at").notNull(), receivedAt: ms("received_at").notNull(),
}, table => [
  uniqueIndex("poll_vote_events_message").on(table.pollId, table.voteMessageId),
  index("poll_vote_events_poll_time").on(table.pollId, table.votedAt),
  index("poll_vote_events_voter").on(table.voterJid),
]);
// Pending WhatsApp confirmations: the participant sends this code to the bot from their number.
export const phoneVerifications = pgTable("phone_verifications", {
  participantId: text("participant_id").primaryKey().references(() => participants.id),
  phone: text("phone").notNull(), codeHash: text("code_hash").notNull(),
  attempts: integer("attempts").notNull().default(0), expiresAt: ms("expires_at").notNull(), createdAt: ms("created_at").notNull(),
}, table => [index("phone_verifications_phone").on(table.phone)]);

// ---- Auctions ----
// An auction is published in one WhatsApp group at starts_at: spoilers first, then each card (photos
// and a 5-option poll) in `position` order. Votes after ends_at do not count.
export const auctions = pgTable("auctions", {
  id: text("id").primaryKey(), name: text("name").notNull(),
  chatJid: text("chat_jid"), // destination group; required before scheduling
  startsAt: ms("starts_at"), // publication time; null while a draft has no date
  endsAt: ms("ends_at"), // bids close; default 23:30 (America/Sao_Paulo) of the publication day
  status: text("status").notNull().default("draft"), // draft | scheduled | running | finished | cancelled
  spoilers: text("spoilers").notNull().default("[]"), // JSON array of image URLs, in publication order
  // Automatic group messages: "30 minutes left", "someone voted on the closing option", and the results.
  notifyReminder: integer("notify_reminder").notNull().default(1),
  notifyBuyout: integer("notify_buyout").notNull().default(1),
  notifyResults: integer("notify_results").notNull().default(1),
  // Days the buyers have, after ends_at, to pay what they won. Shown in the vault and used to tell who pays on time.
  paymentDays: integer("payment_days").notNull().default(7),
  createdBy: text("created_by").references(() => adminAccounts.id),
  publishedAt: ms("published_at"), finishedAt: ms("finished_at"), cancelledAt: ms("cancelled_at"),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [index("auctions_status_start").on(table.status, table.startsAt)]);
// Who the cards sold in the auctions belong to: the partners of the store and people who leave cards on
// consignment. commission_bps is the usual commission of that owner (basis points: 1250 = 12.5%), offered
// when one of their cards is registered; the commission that counts is the one saved in each card.
export const cardOwners = pgTable("card_owners", {
  id: text("id").primaryKey(), name: text("name").notNull(),
  commissionBps: integer("commission_bps").notNull().default(0),
  createdAt: ms("created_at").notNull(),
}, table => [uniqueIndex("card_owners_name").on(sql`lower(${table.name})`)]);
export const auctionCards = pgTable("auction_cards", {
  id: text("id").primaryKey(),
  auctionId: text("auction_id").notNull().references(() => auctions.id, { onDelete: "cascade" }),
  position: integer("position").notNull(), // publication order (drag and drop)
  name: text("name").notNull(), number: text("number"),
  collection: text("collection"), // no longer filled in or shown; kept so older cards do not lose data
  language: text("language").notNull(),
  kind: text("kind").notNull().default("raw"), // raw | graded
  condition: text("condition"), // raw only (see CARD_CONDITIONS)
  grader: text("grader"), grade: text("grade"), // graded only; the grade is text so "9.5" stays exact
  baseCents: integer("base_cents"), // reference value shown in the poll title: eBay for graded cards, Liga for the others
  startCents: integer("start_cents"), incrementCents: integer("increment_cents"),
  frontUrl: text("front_url"), backUrl: text("back_url"), mediaUrl: text("media_url"),
  // Whose card it is and the share of the sale the store keeps (basis points). Null owner = not informed.
  ownerId: text("owner_id").references(() => cardOwners.id), commissionBps: integer("commission_bps").notNull().default(0),
  pollId: text("poll_id").unique().references(() => polls.id), // set when the card is queued for publication
  status: text("status").notNull().default("pending"), // pending | open | sold | unsold | cancelled
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [index("auction_cards_order").on(table.auctionId, table.position), index("auction_cards_owner").on(table.ownerId)]);
// Current winner of each card. The bot writes it from the votes (source = bot); staff corrections
// change this row and are logged in audit_log. The votes themselves (poll_vote_events) never change.
export const auctionAwards = pgTable("auction_awards", {
  id: text("id").primaryKey(),
  cardId: text("card_id").notNull().unique().references(() => auctionCards.id, { onDelete: "cascade" }),
  auctionId: text("auction_id").notNull().references(() => auctions.id, { onDelete: "cascade" }),
  participantId: text("participant_id").references(() => participants.id),
  voterJid: text("voter_jid"), voterPhone: text("voter_phone"), // as voted; kept when there is no participant
  amountCents: integer("amount_cents").notNull(),
  source: text("source").notNull(), // bot | staff
  voteEventId: text("vote_event_id").references(() => pollVoteEvents.id), // the winning vote (source = bot)
  // Where the card is after the auction: waiting for payment (paid_at null), in the vault (paid, no order),
  // or in a shipment the buyer asked for (order_id). Staff confirms the payment. See lib/vault.ts.
  paidAt: ms("paid_at"), paidBy: text("paid_by"),
  orderId: text("order_id").references(() => orders.id),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [index("auction_awards_auction").on(table.auctionId), index("auction_awards_participant").on(table.participantId), index("auction_awards_order").on(table.orderId)]);
// Append-only record of staff corrections: who, when, why, and the values before and after.
export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  adminId: text("admin_id").references(() => adminAccounts.id), adminEmail: text("admin_email").notNull(),
  auctionId: text("auction_id").references(() => auctions.id, { onDelete: "cascade" }),
  entity: text("entity").notNull(), entityId: text("entity_id").notNull(), // e.g. award / card
  action: text("action").notNull(), // e.g. change_winner | change_amount | remove_award | manual_award | mark_unsold
  before: text("before"), after: text("after"), // JSON snapshots
  reason: text("reason").notNull(),
  createdAt: ms("created_at").notNull(),
}, table => [index("audit_log_auction").on(table.auctionId, table.createdAt), index("audit_log_entity").on(table.entity, table.entityId)]);

// ---- Home page carousel ----
// Slides at the top of the home page, in `position` order. kind 'image' is a banner sent by staff; the single
// 'intro' row (id 'intro', created by the migration) is the built-in opening block of the page, so staff can
// move it among the banners or hide it.
export const banners = pgTable("banners", {
  id: text("id").primaryKey(), kind: text("kind").notNull().default("image"), // image | intro
  title: text("title").notNull().default(""), // what the image says, for screen readers
  imageUrl: text("image_url"), mobileImageUrl: text("mobile_image_url"), linkUrl: text("link_url"),
  position: integer("position").notNull().default(0), active: integer("active").notNull().default(1),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [index("banners_order").on(table.position)]);

// ---- Messages (staff → WhatsApp group, sent now or scheduled) ----
// The message is what staff writes; when it is sent or scheduled it becomes bot_outbox commands
// (origin = "message:<id>"), and the worker reports back through their status.
export const messages = pgTable("messages", {
  id: text("id").primaryKey(), chatJid: text("chat_jid"),
  body: text("body").notNull().default(""), // WhatsApp formatting (*bold*, _italic_, ~strike~, ```mono```)
  mentionAll: integer("mention_all").notNull().default(0),
  images: text("images").notNull().default("[]"), // JSON array of image URLs
  poll: text("poll"), // JSON { name, options, multiple } or null
  pollId: text("poll_id").references(() => polls.id), // set when queued
  status: text("status").notNull().default("draft"), // draft | scheduled | sending | sent | failed | cancelled
  sendAt: ms("send_at"), sentAt: ms("sent_at"), error: text("error"),
  createdBy: text("created_by").references(() => adminAccounts.id),
  createdAt: ms("created_at").notNull(), updatedAt: ms("updated_at").notNull(),
}, table => [index("messages_status_time").on(table.status, table.sendAt)]);
