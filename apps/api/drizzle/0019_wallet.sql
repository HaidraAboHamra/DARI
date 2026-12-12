CREATE TYPE "public"."cash_in_kind" AS ENUM('agent', 'driver');--> statement-breakpoint
CREATE TYPE "public"."topup_channel" AS ENUM('syriatel_cash', 'mtn_cash', 'sham_cash');--> statement-breakpoint
CREATE TYPE "public"."topup_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."wallet_owner_type" AS ENUM('user', 'business', 'system');--> statement-breakpoint
CREATE TYPE "public"."wallet_tx_kind" AS ENUM('topup_transfer', 'cash_in', 'change', 'transfer', 'payment', 'refund', 'commission', 'subscription', 'payout', 'adjustment');--> statement-breakpoint
CREATE TABLE "cash_in_points" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"kind" "cash_in_kind" NOT NULL,
	"label" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "platform_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "topup_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"channel" "topup_channel" NOT NULL,
	"amount" integer NOT NULL,
	"reference" text NOT NULL,
	"status" "topup_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"reviewed_by_id" uuid,
	"reviewed_at" timestamp with time zone,
	"tx_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "topup_requests_amount_positive" CHECK ("topup_requests"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "wallet_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_type" "wallet_owner_type" NOT NULL,
	"owner_id" uuid,
	"system_code" text,
	"balance" bigint DEFAULT 0 NOT NULL,
	"credit_limit" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_accounts_owner" CHECK (("wallet_accounts"."owner_type" = 'system') = ("wallet_accounts"."system_code" is not null) and ("wallet_accounts"."owner_type" = 'system') = ("wallet_accounts"."owner_id" is null)),
	CONSTRAINT "wallet_accounts_floor" CHECK ("wallet_accounts"."owner_type" = 'system' or "wallet_accounts"."balance" >= -"wallet_accounts"."credit_limit")
);
--> statement-breakpoint
CREATE TABLE "wallet_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tx_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"balance_after" bigint NOT NULL,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_entries_nonzero" CHECK ("wallet_entries"."amount" <> 0)
);
--> statement-breakpoint
CREATE TABLE "wallet_txs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "wallet_tx_kind" NOT NULL,
	"key" text NOT NULL,
	"ref" text,
	"memo" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cash_in_points" ADD CONSTRAINT "cash_in_points_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_in_points" ADD CONSTRAINT "cash_in_points_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topup_requests" ADD CONSTRAINT "topup_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topup_requests" ADD CONSTRAINT "topup_requests_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topup_requests" ADD CONSTRAINT "topup_requests_tx_id_wallet_txs_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."wallet_txs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_tx_id_wallet_txs_id_fk" FOREIGN KEY ("tx_id") REFERENCES "public"."wallet_txs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_account_id_wallet_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."wallet_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_txs" ADD CONSTRAINT "wallet_txs_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "topup_requests_channel_reference" ON "topup_requests" USING btree ("channel",lower("reference"));--> statement-breakpoint
CREATE INDEX "topup_requests_status_id_index" ON "topup_requests" USING btree ("status","id");--> statement-breakpoint
CREATE INDEX "topup_requests_user_id_id_index" ON "topup_requests" USING btree ("user_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_accounts_owner_type_owner_id_index" ON "wallet_accounts" USING btree ("owner_type","owner_id") WHERE "wallet_accounts"."owner_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_accounts_system_code_index" ON "wallet_accounts" USING btree ("system_code") WHERE "wallet_accounts"."system_code" is not null;--> statement-breakpoint
CREATE INDEX "wallet_entries_account_id_id_index" ON "wallet_entries" USING btree ("account_id","id");--> statement-breakpoint
CREATE INDEX "wallet_entries_tx_id_index" ON "wallet_entries" USING btree ("tx_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_txs_key_index" ON "wallet_txs" USING btree ("key");--> statement-breakpoint
CREATE INDEX "wallet_txs_ref_index" ON "wallet_txs" USING btree ("ref");