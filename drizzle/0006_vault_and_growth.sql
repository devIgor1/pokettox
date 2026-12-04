CREATE TABLE "group_sizes" (
	"jid" text NOT NULL,
	"day" text NOT NULL,
	"size" integer NOT NULL,
	CONSTRAINT "group_sizes_jid_day_pk" PRIMARY KEY("jid","day")
);
--> statement-breakpoint
ALTER TABLE "auction_awards" ADD COLUMN "paid_at" bigint;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD COLUMN "paid_by" text;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD COLUMN "order_id" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "participant_id" text;--> statement-breakpoint
ALTER TABLE "auction_awards" ADD CONSTRAINT "auction_awards_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_participant_id_participants_id_fk" FOREIGN KEY ("participant_id") REFERENCES "public"."participants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auction_awards_order" ON "auction_awards" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "orders_participant" ON "orders" USING btree ("participant_id");