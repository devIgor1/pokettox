CREATE TABLE "banners" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text DEFAULT 'image' NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"image_url" text,
	"mobile_image_url" text,
	"link_url" text,
	"position" integer DEFAULT 0 NOT NULL,
	"active" integer DEFAULT 1 NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "card_owners" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"commission_bps" integer DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "auction_cards" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "auction_cards" ADD COLUMN "commission_bps" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "payment_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
CREATE INDEX "banners_order" ON "banners" USING btree ("position");--> statement-breakpoint
CREATE UNIQUE INDEX "card_owners_name" ON "card_owners" USING btree (lower("name"));--> statement-breakpoint
ALTER TABLE "auction_cards" ADD CONSTRAINT "auction_cards_owner_id_card_owners_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."card_owners"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auction_cards_owner" ON "auction_cards" USING btree ("owner_id");--> statement-breakpoint
-- The opening block of the home page is one of the slides, so staff can order or hide it among the banners.
INSERT INTO "banners" ("id","kind","title","position","active","created_at","updated_at") VALUES ('intro','intro','Apresentação da loja',0,1,(extract(epoch from now())*1000)::bigint,(extract(epoch from now())*1000)::bigint);
