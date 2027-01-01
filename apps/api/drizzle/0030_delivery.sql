CREATE TYPE "public"."courier_cash_mode" AS ENUM('pay_on_pickup', 'carry_cash');--> statement-breakpoint
CREATE TYPE "public"."courier_status" AS ENUM('pending', 'approved', 'suspended', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."courier_vehicle" AS ENUM('foot', 'bicycle', 'moto', 'car');--> statement-breakpoint
CREATE TYPE "public"."delivery_payer" AS ENUM('sender', 'recipient');--> statement-breakpoint
CREATE TYPE "public"."delivery_provider" AS ENUM('dari', 'shop');--> statement-breakpoint
CREATE TYPE "public"."delivery_offer_status" AS ENUM('offered', 'accepted', 'declined', 'expired', 'withdrawn');--> statement-breakpoint
CREATE TABLE "couriers" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"city_id" uuid NOT NULL,
	"status" "courier_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"vehicle" "courier_vehicle" DEFAULT 'moto' NOT NULL,
	"plate" text,
	"photo_url" text,
	"online" boolean DEFAULT false NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"last_seen_at" timestamp with time zone,
	"cash_mode" "courier_cash_mode" DEFAULT 'pay_on_pickup' NOT NULL,
	"cash_limit" integer NOT NULL,
	"rating_sum" integer DEFAULT 0 NOT NULL,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"trips" integer DEFAULT 0 NOT NULL,
	"reviewed_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "delivery_messages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"task_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"photo_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "delivery_offers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"task_id" uuid NOT NULL,
	"courier_id" uuid NOT NULL,
	"status" "delivery_offer_status" DEFAULT 'offered' NOT NULL,
	"km" real,
	"expires_at" timestamp with time zone NOT NULL,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wallet_accounts" DROP CONSTRAINT "wallet_accounts_floor";--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "delivery_by" "delivery_provider" DEFAULT 'dari' NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "free_delivery_over" integer;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "number" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "provider" "delivery_provider" DEFAULT 'dari' NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "commission" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "payment" "order_payment" DEFAULT 'cash' NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "payer" "delivery_payer" DEFAULT 'recipient' NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "cash_mode" "courier_cash_mode";--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "goods" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "collect" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "budget" integer;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "receipt_amount" integer;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "receipt_url" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "receipt_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "track_token" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "distance_km" real;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "dispatch_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "alerted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "arrived_pickup_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "picked_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "arrived_dropoff_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "courier_lat" double precision;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "courier_lng" double precision;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "courier_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "handover" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "proof_url" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "fail_reason" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "rating" integer;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ADD COLUMN "rating_comment" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_cost" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_shop_share" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_by" "delivery_provider" DEFAULT 'dari' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "platform_discount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "scheduled_for" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wallet_accounts" ADD COLUMN "overdraft" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Rows from before the delivery engine: a number, a handover code, a link, and who pays what.
UPDATE "orders" SET "delivery_cost" = "delivery_fee";--> statement-breakpoint
UPDATE "delivery_tasks" t SET
	"number" = coalesce((SELECT o."number" FROM "orders" o WHERE o."id" = t."order_id"), 'E-' || upper(substr(md5(t."id"::text), 1, 8))),
	"code" = lpad((floor(random() * 10000))::int::text, 4, '0'),
	"track_token" = replace(gen_random_uuid()::text, '-', ''),
	"collect" = CASE WHEN t."order_id" IS NULL THEN t."fee" ELSE 0 END;--> statement-breakpoint
UPDATE "delivery_tasks" t SET
	"payment" = o."payment",
	"goods" = o."subtotal" - o."discount",
	"collect" = CASE WHEN o."payment" = 'cash' THEN o."total" ELSE 0 END
FROM "orders" o WHERE o."id" = t."order_id";--> statement-breakpoint
ALTER TABLE "delivery_tasks" ALTER COLUMN "number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ALTER COLUMN "code" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "delivery_tasks" ALTER COLUMN "track_token" SET NOT NULL;--> statement-breakpoint
-- Everyone already holding the courier role keeps working.
INSERT INTO "couriers" ("user_id", "city_id", "status", "cash_limit")
SELECT u."id", coalesce(u."city_id", (SELECT c."id" FROM "cities" c ORDER BY c."id" LIMIT 1)), 'approved', 500000
FROM "users" u WHERE u."role" = 'courier' AND u."deleted_at" IS NULL AND EXISTS (SELECT 1 FROM "cities");--> statement-breakpoint
ALTER TABLE "couriers" ADD CONSTRAINT "couriers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "couriers" ADD CONSTRAINT "couriers_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "couriers" ADD CONSTRAINT "couriers_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_messages" ADD CONSTRAINT "delivery_messages_task_id_delivery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."delivery_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_messages" ADD CONSTRAINT "delivery_messages_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_offers" ADD CONSTRAINT "delivery_offers_task_id_delivery_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."delivery_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_offers" ADD CONSTRAINT "delivery_offers_courier_id_users_id_fk" FOREIGN KEY ("courier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "couriers_status_online_index" ON "couriers" USING btree ("status","online");--> statement-breakpoint
CREATE INDEX "delivery_messages_task_id_id_index" ON "delivery_messages" USING btree ("task_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_offers_task_open" ON "delivery_offers" USING btree ("task_id") WHERE "delivery_offers"."status" = 'offered';--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_offers_courier_open" ON "delivery_offers" USING btree ("courier_id") WHERE "delivery_offers"."status" = 'offered';--> statement-breakpoint
CREATE INDEX "delivery_offers_task_id_courier_id_index" ON "delivery_offers" USING btree ("task_id","courier_id");--> statement-breakpoint
CREATE INDEX "delivery_tasks_waiting_idx" ON "delivery_tasks" USING btree ("dispatch_at") WHERE "delivery_tasks"."status" = 'requested';--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_tasks_track_token_index" ON "delivery_tasks" USING btree ("track_token");--> statement-breakpoint
CREATE UNIQUE INDEX "delivery_tasks_key_idx" ON "delivery_tasks" USING btree ("requester_id","key");--> statement-breakpoint
ALTER TABLE "wallet_accounts" ADD CONSTRAINT "wallet_accounts_floor" CHECK ("wallet_accounts"."owner_type" = 'system' or "wallet_accounts"."balance" >= -("wallet_accounts"."credit_limit" + "wallet_accounts"."overdraft"));