ALTER TABLE "auctions" ADD COLUMN "notify_reminder" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "notify_buyout" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "auctions" ADD COLUMN "notify_results" integer DEFAULT 1 NOT NULL;