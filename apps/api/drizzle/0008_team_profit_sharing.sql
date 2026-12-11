CREATE TYPE "public"."ledger_kind" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TYPE "public"."ledger_source" AS ENUM('manual', 'subscription');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('proposed', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "ledger_kind" NOT NULL,
	"category" text NOT NULL,
	"amount" integer NOT NULL,
	"occurred_on" date NOT NULL,
	"period" date NOT NULL,
	"method" "payment_method" NOT NULL,
	"counterparty" text,
	"note" text,
	"source" "ledger_source" DEFAULT 'manual' NOT NULL,
	"source_id" uuid,
	"recorded_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_amount_positive" CHECK ("ledger_entries"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "team_allocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"period" date NOT NULL,
	"department_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"points" integer NOT NULL,
	"amount" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_departments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"share_bps" integer DEFAULT 0 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_departments_share_range" CHECK ("team_departments"."share_bps" between 0 and 10000)
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"is_head" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_payouts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"amount" integer NOT NULL,
	"method" "payment_method" NOT NULL,
	"paid_on" date NOT NULL,
	"reference" text,
	"note" text,
	"recorded_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_payouts_amount_positive" CHECK ("team_payouts"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "team_periods" (
	"period" date PRIMARY KEY NOT NULL,
	"income" integer NOT NULL,
	"expenses" integer NOT NULL,
	"profit" integer NOT NULL,
	"loss_carry_in" integer NOT NULL,
	"distributable" integer NOT NULL,
	"loss_carry_out" integer NOT NULL,
	"snapshot" jsonb NOT NULL,
	"closed_by_id" uuid NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"department_id" uuid NOT NULL,
	"assignee_id" uuid NOT NULL,
	"title" text NOT NULL,
	"details" text,
	"points" integer NOT NULL,
	"status" "task_status" DEFAULT 'proposed' NOT NULL,
	"period" date NOT NULL,
	"done_on" date NOT NULL,
	"created_by_id" uuid NOT NULL,
	"reviewed_by_id" uuid,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_tasks_points_range" CHECK ("team_tasks"."points" between 1 and 100)
);
--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_allocations" ADD CONSTRAINT "team_allocations_period_team_periods_period_fk" FOREIGN KEY ("period") REFERENCES "public"."team_periods"("period") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_allocations" ADD CONSTRAINT "team_allocations_department_id_team_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."team_departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_allocations" ADD CONSTRAINT "team_allocations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_department_id_team_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."team_departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_payouts" ADD CONSTRAINT "team_payouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_payouts" ADD CONSTRAINT "team_payouts_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_periods" ADD CONSTRAINT "team_periods_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_department_id_team_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."team_departments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_assignee_id_users_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_tasks" ADD CONSTRAINT "team_tasks_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_entries_period_kind_index" ON "ledger_entries" USING btree ("period","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_entries_source_id_index" ON "ledger_entries" USING btree ("source_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_allocations_period_department_id_user_id_index" ON "team_allocations" USING btree ("period","department_id","user_id");--> statement-breakpoint
CREATE INDEX "team_allocations_user_id_index" ON "team_allocations" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_departments_name_index" ON "team_departments" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_user_id_department_id_index" ON "team_members" USING btree ("user_id","department_id");--> statement-breakpoint
CREATE INDEX "team_members_department_id_index" ON "team_members" USING btree ("department_id");--> statement-breakpoint
CREATE INDEX "team_payouts_user_id_paid_on_index" ON "team_payouts" USING btree ("user_id","paid_on");--> statement-breakpoint
CREATE INDEX "team_tasks_period_department_id_status_index" ON "team_tasks" USING btree ("period","department_id","status");--> statement-breakpoint
CREATE INDEX "team_tasks_assignee_id_period_index" ON "team_tasks" USING btree ("assignee_id","period");--> statement-breakpoint
-- Subscription payments recorded before the ledger existed become automatic income entries.
INSERT INTO "ledger_entries" ("id", "kind", "category", "amount", "occurred_on", "period", "method", "counterparty", "note", "source", "source_id", "recorded_by_id", "created_at")
SELECT gen_random_uuid(), 'income', 'subscriptions', p."amount",
       (p."created_at" AT TIME ZONE 'Asia/Damascus')::date,
       date_trunc('month', p."created_at" AT TIME ZONE 'Asia/Damascus')::date,
       p."method", b."name", 'اشتراك ' || p."months" || ' شهر', 'subscription', p."id", p."recorded_by_id", p."created_at"
FROM "plan_payments" p JOIN "businesses" b ON b."id" = p."business_id"
WHERE p."amount" > 0
ON CONFLICT DO NOTHING;
