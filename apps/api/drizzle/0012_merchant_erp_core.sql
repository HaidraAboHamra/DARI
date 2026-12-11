CREATE TYPE "public"."account_type" AS ENUM('asset', 'liability', 'equity', 'income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."erp_currency" AS ENUM('SYP', 'USD');--> statement-breakpoint
CREATE TYPE "public"."journal_source" AS ENUM('manual', 'voucher', 'opening', 'reversal', 'sale', 'purchase', 'stock', 'pos_shift');--> statement-breakpoint
CREATE TYPE "public"."party_kind" AS ENUM('customer', 'supplier', 'both');--> statement-breakpoint
CREATE TYPE "public"."system_account" AS ENUM('cash_syp', 'cash_usd', 'bank', 'receivable', 'inventory', 'payable', 'equity', 'opening_balance', 'sales', 'sales_returns', 'discounts', 'fx_gain_loss', 'cash_over_short', 'cogs', 'inventory_adjust', 'purchases', 'expense_general');--> statement-breakpoint
CREATE TYPE "public"."voucher_kind" AS ENUM('receipt', 'payment', 'expense', 'customer_charge', 'supplier_charge');--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'ledger';--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'inventory';--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'pos';--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'accounting';--> statement-breakpoint
CREATE TABLE "erp_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"type" "account_type" NOT NULL,
	"system_key" "system_account",
	"currency" "erp_currency",
	"quick_expense" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "erp_exchange_rates" (
	"business_id" uuid NOT NULL,
	"currency" "erp_currency" NOT NULL,
	"date" date NOT NULL,
	"rate" numeric(18, 4) NOT NULL,
	"set_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "erp_exchange_rates_business_id_currency_date_pk" PRIMARY KEY("business_id","currency","date")
);
--> statement-breakpoint
CREATE TABLE "erp_journal_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"date" date NOT NULL,
	"memo" text NOT NULL,
	"source" "journal_source" NOT NULL,
	"source_id" uuid,
	"reverses_id" uuid,
	"reversed_by_id" uuid,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "erp_journal_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entry_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"date" date NOT NULL,
	"account_id" uuid NOT NULL,
	"party_id" uuid,
	"debit" bigint DEFAULT 0 NOT NULL,
	"credit" bigint DEFAULT 0 NOT NULL,
	"currency" "erp_currency" DEFAULT 'SYP' NOT NULL,
	"amount_currency" bigint NOT NULL,
	"rate" numeric(18, 4) DEFAULT 1 NOT NULL,
	"memo" text,
	CONSTRAINT "erp_line_one_side" CHECK ("erp_journal_lines"."debit" >= 0 and "erp_journal_lines"."credit" >= 0 and ("erp_journal_lines"."debit" = 0) <> ("erp_journal_lines"."credit" = 0))
);
--> statement-breakpoint
CREATE TABLE "erp_parties" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"kind" "party_kind" NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"address" text,
	"user_id" uuid,
	"credit_limit" bigint,
	"note" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "erp_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"base_currency" "erp_currency" DEFAULT 'SYP' NOT NULL,
	"next_entry_number" integer DEFAULT 1 NOT NULL,
	"locked_through" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "erp_vouchers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"kind" "voucher_kind" NOT NULL,
	"date" date NOT NULL,
	"party_id" uuid,
	"account_id" uuid,
	"cash_account_id" uuid,
	"currency" "erp_currency" NOT NULL,
	"amount" bigint NOT NULL,
	"rate" numeric(18, 4) NOT NULL,
	"base_amount" bigint NOT NULL,
	"memo" text,
	"entry_id" uuid NOT NULL,
	"voided_at" timestamp with time zone,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "erp_accounts" ADD CONSTRAINT "erp_accounts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_exchange_rates" ADD CONSTRAINT "erp_exchange_rates_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_exchange_rates" ADD CONSTRAINT "erp_exchange_rates_set_by_id_users_id_fk" FOREIGN KEY ("set_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_journal_entries" ADD CONSTRAINT "erp_journal_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_journal_entries" ADD CONSTRAINT "erp_journal_entries_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_journal_lines" ADD CONSTRAINT "erp_journal_lines_entry_id_erp_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."erp_journal_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_journal_lines" ADD CONSTRAINT "erp_journal_lines_account_id_erp_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."erp_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_journal_lines" ADD CONSTRAINT "erp_journal_lines_party_id_erp_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."erp_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_parties" ADD CONSTRAINT "erp_parties_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_parties" ADD CONSTRAINT "erp_parties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_settings" ADD CONSTRAINT "erp_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_party_id_erp_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."erp_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_account_id_erp_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."erp_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_cash_account_id_erp_accounts_id_fk" FOREIGN KEY ("cash_account_id") REFERENCES "public"."erp_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_entry_id_erp_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."erp_journal_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_vouchers" ADD CONSTRAINT "erp_vouchers_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "erp_accounts_business_id_code_index" ON "erp_accounts" USING btree ("business_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "erp_accounts_system_key" ON "erp_accounts" USING btree ("business_id","system_key") WHERE "erp_accounts"."system_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "erp_journal_entries_business_id_number_index" ON "erp_journal_entries" USING btree ("business_id","number");--> statement-breakpoint
CREATE INDEX "erp_journal_entries_business_id_date_index" ON "erp_journal_entries" USING btree ("business_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "erp_entries_one_per_source" ON "erp_journal_entries" USING btree ("business_id","source","source_id") WHERE "erp_journal_entries"."source_id" is not null;--> statement-breakpoint
CREATE INDEX "erp_journal_lines_business_id_account_id_date_index" ON "erp_journal_lines" USING btree ("business_id","account_id","date");--> statement-breakpoint
CREATE INDEX "erp_journal_lines_business_id_party_id_date_index" ON "erp_journal_lines" USING btree ("business_id","party_id","date") WHERE "erp_journal_lines"."party_id" is not null;--> statement-breakpoint
CREATE INDEX "erp_journal_lines_entry_id_index" ON "erp_journal_lines" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "erp_parties_business_id_name_index" ON "erp_parties" USING btree ("business_id","name");--> statement-breakpoint
CREATE INDEX "erp_parties_business_id_phone_index" ON "erp_parties" USING btree ("business_id","phone");--> statement-breakpoint
CREATE INDEX "erp_vouchers_business_id_date_index" ON "erp_vouchers" USING btree ("business_id","date");--> statement-breakpoint
CREATE INDEX "erp_vouchers_business_id_party_id_index" ON "erp_vouchers" USING btree ("business_id","party_id");