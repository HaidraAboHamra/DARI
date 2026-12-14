CREATE TABLE "business_bundles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"bundle_id" text NOT NULL,
	"name_ar" text NOT NULL,
	"services" "merchant_service"[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "service_trials" (
	"business_id" uuid NOT NULL,
	"service" "merchant_service" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"started_by_id" uuid NOT NULL,
	CONSTRAINT "service_trials_business_id_service_pk" PRIMARY KEY("business_id","service")
);
--> statement-breakpoint
ALTER TABLE "plan_payments" DROP CONSTRAINT "plan_payments_one_item";--> statement-breakpoint
ALTER TABLE "subscription_requests" DROP CONSTRAINT "subscription_requests_one_item";--> statement-breakpoint
ALTER TABLE "plan_payments" ADD COLUMN "bundle_id" text;--> statement-breakpoint
ALTER TABLE "plan_payments" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "business_service_switches" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD COLUMN "bundle_id" text;--> statement-breakpoint
ALTER TABLE "business_bundles" ADD CONSTRAINT "business_bundles_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_bundles" ADD CONSTRAINT "business_bundles_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_trials" ADD CONSTRAINT "service_trials_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_trials" ADD CONSTRAINT "service_trials_started_by_id_users_id_fk" FOREIGN KEY ("started_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "business_bundles_business_id_bundle_id_index" ON "business_bundles" USING btree ("business_id","bundle_id");--> statement-breakpoint
CREATE INDEX "service_trials_ends_at_index" ON "service_trials" USING btree ("ends_at");--> statement-breakpoint
CREATE INDEX "plan_payments_period_end_index" ON "plan_payments" USING btree ("period_end");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_requests_pending_bundle" ON "subscription_requests" USING btree ("business_id","bundle_id") WHERE "subscription_requests"."status" = 'pending' and "subscription_requests"."bundle_id" is not null;--> statement-breakpoint
ALTER TABLE "plan_payments" ADD CONSTRAINT "plan_payments_idempotencyKey_unique" UNIQUE("idempotency_key");--> statement-breakpoint
ALTER TABLE "plan_payments" ADD CONSTRAINT "plan_payments_one_item" CHECK (num_nonnulls("plan_payments"."plan", "plan_payments"."service", "plan_payments"."bundle_id") = 1);--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD CONSTRAINT "subscription_requests_one_item" CHECK (num_nonnulls("subscription_requests"."plan", "subscription_requests"."service", "subscription_requests"."bundle_id") = 1);