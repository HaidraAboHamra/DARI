CREATE TYPE "public"."delivery_offer" AS ENUM('shop', 'code', 'plus');--> statement-breakpoint
CREATE TYPE "public"."point_kind" AS ENUM('order', 'errand', 'ride', 'redeem');--> statement-breakpoint
ALTER TYPE "public"."coupon_kind" ADD VALUE 'free_delivery';--> statement-breakpoint
CREATE TABLE "user_addresses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text NOT NULL,
	"place" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "loyalty_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"plus_since" timestamp with time zone,
	"plus_until" timestamp with time zone,
	"plus_auto_renew" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_points_not_negative" CHECK ("loyalty_accounts"."points" >= 0)
);
--> statement-breakpoint
CREATE TABLE "point_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"points" integer NOT NULL,
	"kind" "point_kind" NOT NULL,
	"key" text NOT NULL,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "point_entries_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "coupons" ALTER COLUMN "business_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_offer" "delivery_offer";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "compare_at" integer;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "per_user" integer;--> statement-breakpoint
ALTER TABLE "coupons" ADD COLUMN "first_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "user_addresses" ADD CONSTRAINT "user_addresses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "point_entries" ADD CONSTRAINT "point_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_addresses_user_id_index" ON "user_addresses" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "loyalty_accounts_plus_until_index" ON "loyalty_accounts" USING btree ("plus_until");--> statement-breakpoint
CREATE INDEX "point_entries_user_id_id_index" ON "point_entries" USING btree ("user_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "coupons_dari_code_idx" ON "coupons" USING btree ("code") WHERE "coupons"."business_id" is null;