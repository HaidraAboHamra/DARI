CREATE TABLE "retail_settings" (
	"business_id" uuid PRIMARY KEY NOT NULL,
	"scale" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "parent_id" uuid;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "variant" jsonb;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "plu" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "generic_name" text;--> statement-breakpoint
ALTER TABLE "inventory_items" ADD COLUMN "rx_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "retail_settings" ADD CONSTRAINT "retail_settings_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_parent_id_products_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "products_parent_id_index" ON "products" USING btree ("parent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "inventory_items_plu" ON "inventory_items" USING btree ("business_id","plu") WHERE "inventory_items"."plu" is not null;