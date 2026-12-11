CREATE TYPE "public"."merchant_service" AS ENUM('coupons', 'crm', 'catalog_import', 'broadcasts', 'smart_insights', 'ticketing', 'featured');--> statement-breakpoint
CREATE TYPE "public"."subscription_request_status" AS ENUM('pending', 'approved', 'declined', 'cancelled');--> statement-breakpoint
CREATE TABLE "business_addons" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"service" "merchant_service" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscription_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"plan" "plan_id",
	"service" "merchant_service",
	"months" integer NOT NULL,
	"note" text,
	"status" "subscription_request_status" DEFAULT 'pending' NOT NULL,
	"requested_by_id" uuid NOT NULL,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"payment_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_requests_one_item" CHECK (("subscription_requests"."plan" is null) <> ("subscription_requests"."service" is null))
);
--> statement-breakpoint
ALTER TABLE "plan_payments" ALTER COLUMN "plan" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_payments" ADD COLUMN "service" "merchant_service";--> statement-breakpoint
ALTER TABLE "business_addons" ADD CONSTRAINT "business_addons_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_addons" ADD CONSTRAINT "business_addons_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD CONSTRAINT "subscription_requests_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD CONSTRAINT "subscription_requests_requested_by_id_users_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD CONSTRAINT "subscription_requests_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_requests" ADD CONSTRAINT "subscription_requests_payment_id_plan_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."plan_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "business_addons_business_id_service_index" ON "business_addons" USING btree ("business_id","service");--> statement-breakpoint
CREATE INDEX "subscription_requests_status_id_index" ON "subscription_requests" USING btree ("status","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "subscription_requests_business_id_id_index" ON "subscription_requests" USING btree ("business_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_requests_pending_plan" ON "subscription_requests" USING btree ("business_id","plan") WHERE "subscription_requests"."status" = 'pending' and "subscription_requests"."plan" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_requests_pending_service" ON "subscription_requests" USING btree ("business_id","service") WHERE "subscription_requests"."status" = 'pending' and "subscription_requests"."service" is not null;--> statement-breakpoint
ALTER TABLE "plan_payments" ADD CONSTRAINT "plan_payments_one_item" CHECK (("plan_payments"."plan" is null) <> ("plan_payments"."service" is null));