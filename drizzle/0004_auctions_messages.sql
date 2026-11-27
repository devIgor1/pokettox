CREATE TABLE "auction_awards" (
	"id" text PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"auction_id" text NOT NULL,
	"participant_id" text,
	"voter_jid" text,
	"voter_phone" text,
	"amount_cents" integer NOT NULL,
	"source" text NOT NULL,
	"vote_event_id" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "auction_awards_card_id_unique" UNIQUE("card_id")
);
--> statement-breakpoint
CREATE TABLE "auction_cards" (
	"id" text PRIMARY KEY NOT NULL,
	"auction_id" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"number" text,
	"collection" text,
	"language" text NOT NULL,
	"kind" text DEFAULT 'raw' NOT NULL,
	"condition" text,
	"grader" text,
	"grade" text,
	"base_cents" integer,
	"start_cents" integer,
	"increment_cents" integer,
	"front_url" text,
	"back_url" text,
	"media_url" text,
	"poll_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "auction_cards_poll_id_unique" UNIQUE("poll_id")
);
--> statement-breakpoint
CREATE TABLE "auctions" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"chat_jid" text,
	"starts_at" bigint,
	"ends_at" bigint,
	"status" text DEFAULT 'draft' NOT NULL,
	"spoilers" text DEFAULT '[]' NOT NULL,
	"created_by" text,
	"published_at" bigint,
	"finished_at" bigint,
	"cancelled_at" bigint,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"admin_id" text,
	"admin_email" text NOT NULL,
	"auction_id" text,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"action" text NOT NULL,
	"before" text,
	"after" text,
	"reason" text NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" text PRIMARY KEY NOT NULL,
	"chat_jid" text,
	"body" text DEFAULT '' NOT NULL,
	"mention_all" integer DEFAULT 0 NOT NULL,
	"images" text DEFAULT '[]' NOT NULL,
	"poll" text,
	"poll_id" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"send_at" bigint,
	"sent_at" bigint,
	"error" text,
	"created_by" text,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bot_outbox" ADD COLUMN "origin" text;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD CONSTRAINT "auction_awards_card_id_auction_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."auction_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD CONSTRAINT "auction_awards_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD CONSTRAINT "auction_awards_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD CONSTRAINT "auction_awards_vote_event_id_poll_vote_events_id_fk" FOREIGN KEY ("vote_event_id") REFERENCES "public"."poll_vote_events"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_cards" ADD CONSTRAINT "auction_cards_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auction_cards" ADD CONSTRAINT "auction_cards_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auctions" ADD CONSTRAINT "auctions_created_by_admin_accounts_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_admin_id_admin_accounts_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_auction_id_auctions_id_fk" FOREIGN KEY ("auction_id") REFERENCES "public"."auctions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_created_by_admin_accounts_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admin_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auction_awards_auction" ON "auction_awards" USING btree ("auction_id");--> statement-breakpoint
CREATE INDEX "auction_awards_participant" ON "auction_awards" USING btree ("participant_id");--> statement-breakpoint
CREATE INDEX "auction_cards_order" ON "auction_cards" USING btree ("auction_id","position");--> statement-breakpoint
CREATE INDEX "auctions_status_start" ON "auctions" USING btree ("status","starts_at");--> statement-breakpoint
CREATE INDEX "audit_log_auction" ON "audit_log" USING btree ("auction_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_entity" ON "audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "messages_status_time" ON "messages" USING btree ("status","send_at");--> statement-breakpoint
CREATE INDEX "bot_outbox_origin" ON "bot_outbox" USING btree ("origin");