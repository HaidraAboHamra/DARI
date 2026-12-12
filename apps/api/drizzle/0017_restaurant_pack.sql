CREATE TYPE "public"."dining_item_status" AS ENUM('held', 'fired', 'ready', 'served', 'void');--> statement-breakpoint
CREATE TYPE "public"."dining_request" AS ENUM('waiter', 'bill');--> statement-breakpoint
CREATE TYPE "public"."dining_source" AS ENUM('staff', 'guest');--> statement-breakpoint
CREATE TYPE "public"."dining_tab_status" AS ENUM('open', 'closed', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."business_role" ADD VALUE 'waiter' BEFORE 'viewer';--> statement-breakpoint
ALTER TYPE "public"."business_role" ADD VALUE 'kitchen' BEFORE 'viewer';--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'dine_in';--> statement-breakpoint
CREATE TABLE "dining_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"tab_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit_price" integer NOT NULL,
	"qty" integer NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"course" smallint DEFAULT 1 NOT NULL,
	"station" text NOT NULL,
	"status" "dining_item_status" NOT NULL,
	"source" "dining_source" DEFAULT 'staff' NOT NULL,
	"added_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"fired_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"void_reason" text
);
--> statement-breakpoint
CREATE TABLE "dining_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"layout_id" uuid,
	"stations" jsonb NOT NULL,
	"routes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"qr_ordering" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dining_table_codes" (
	"code" text PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"table_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dining_tabs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"table_id" text NOT NULL,
	"table_label" text NOT NULL,
	"status" "dining_tab_status" DEFAULT 'open' NOT NULL,
	"guests" smallint DEFAULT 2 NOT NULL,
	"waiter_id" uuid,
	"current_course" smallint DEFAULT 1 NOT NULL,
	"request" "dining_request",
	"requested_at" timestamp with time zone,
	"sale_id" uuid,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "dining_items" ADD CONSTRAINT "dining_items_tab_id_dining_tabs_id_fk" FOREIGN KEY ("tab_id") REFERENCES "public"."dining_tabs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_items" ADD CONSTRAINT "dining_items_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_items" ADD CONSTRAINT "dining_items_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_items" ADD CONSTRAINT "dining_items_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_settings" ADD CONSTRAINT "dining_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_settings" ADD CONSTRAINT "dining_settings_layout_id_venue_layouts_id_fk" FOREIGN KEY ("layout_id") REFERENCES "public"."venue_layouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_table_codes" ADD CONSTRAINT "dining_table_codes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_tabs" ADD CONSTRAINT "dining_tabs_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dining_tabs" ADD CONSTRAINT "dining_tabs_waiter_id_users_id_fk" FOREIGN KEY ("waiter_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dining_items_tab_id_index" ON "dining_items" USING btree ("tab_id");--> statement-breakpoint
CREATE INDEX "dining_items_kds" ON "dining_items" USING btree ("business_id","station","status");--> statement-breakpoint
CREATE UNIQUE INDEX "dining_table_codes_business_id_table_id_index" ON "dining_table_codes" USING btree ("business_id","table_id");--> statement-breakpoint
CREATE INDEX "dining_tabs_business_id_status_index" ON "dining_tabs" USING btree ("business_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "dining_tabs_one_open" ON "dining_tabs" USING btree ("business_id","table_id") WHERE "dining_tabs"."status" = 'open';