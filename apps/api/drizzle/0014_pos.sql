CREATE TYPE "public"."pos_sale_kind" AS ENUM('sale', 'return');--> statement-breakpoint
CREATE TYPE "public"."pos_shift_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TABLE "pos_registers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"warehouse_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos_sale_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sale_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"name" text NOT NULL,
	"qty" numeric(18, 3) NOT NULL,
	"unit_price" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"total" bigint NOT NULL,
	"unit_cost" numeric(18, 4) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos_sales" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"kind" "pos_sale_kind" DEFAULT 'sale' NOT NULL,
	"register_id" uuid NOT NULL,
	"shift_id" uuid NOT NULL,
	"return_of_id" uuid,
	"receipt_no" text,
	"sold_at" timestamp with time zone NOT NULL,
	"date" date NOT NULL,
	"cashier_id" uuid NOT NULL,
	"party_id" uuid,
	"rate" numeric(18, 4),
	"subtotal" bigint NOT NULL,
	"discount" bigint DEFAULT 0 NOT NULL,
	"total" bigint NOT NULL,
	"payments" jsonb NOT NULL,
	"change" bigint DEFAULT 0 NOT NULL,
	"cost" bigint DEFAULT 0 NOT NULL,
	"flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"entry_id" uuid NOT NULL,
	"voided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pos_shifts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"register_id" uuid NOT NULL,
	"status" "pos_shift_status" DEFAULT 'open' NOT NULL,
	"opened_by_id" uuid NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"opening" jsonb NOT NULL,
	"closed_by_id" uuid,
	"closed_at" timestamp with time zone,
	"expected" jsonb,
	"counted" jsonb,
	"entry_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pos_registers" ADD CONSTRAINT "pos_registers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_registers" ADD CONSTRAINT "pos_registers_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sale_lines" ADD CONSTRAINT "pos_sale_lines_sale_id_pos_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."pos_sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sale_lines" ADD CONSTRAINT "pos_sale_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_register_id_pos_registers_id_fk" FOREIGN KEY ("register_id") REFERENCES "public"."pos_registers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_shift_id_pos_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."pos_shifts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_cashier_id_users_id_fk" FOREIGN KEY ("cashier_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_party_id_erp_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."erp_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_sales" ADD CONSTRAINT "pos_sales_entry_id_erp_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."erp_journal_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_register_id_pos_registers_id_fk" FOREIGN KEY ("register_id") REFERENCES "public"."pos_registers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_opened_by_id_users_id_fk" FOREIGN KEY ("opened_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_shifts" ADD CONSTRAINT "pos_shifts_entry_id_erp_journal_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."erp_journal_entries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pos_registers_business_id_index" ON "pos_registers" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "pos_sale_lines_sale_id_index" ON "pos_sale_lines" USING btree ("sale_id");--> statement-breakpoint
CREATE INDEX "pos_sale_lines_product_id_index" ON "pos_sale_lines" USING btree ("product_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pos_sales_business_id_number_index" ON "pos_sales" USING btree ("business_id","number");--> statement-breakpoint
CREATE INDEX "pos_sales_business_id_date_index" ON "pos_sales" USING btree ("business_id","date");--> statement-breakpoint
CREATE INDEX "pos_sales_shift_id_index" ON "pos_sales" USING btree ("shift_id");--> statement-breakpoint
CREATE INDEX "pos_sales_return_of_id_index" ON "pos_sales" USING btree ("return_of_id");--> statement-breakpoint
CREATE INDEX "pos_sales_flagged" ON "pos_sales" USING btree ("business_id") WHERE jsonb_array_length("pos_sales"."flags") > 0;--> statement-breakpoint
CREATE INDEX "pos_shifts_business_id_opened_at_index" ON "pos_shifts" USING btree ("business_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pos_shifts_one_open" ON "pos_shifts" USING btree ("register_id") WHERE "pos_shifts"."status" = 'open';