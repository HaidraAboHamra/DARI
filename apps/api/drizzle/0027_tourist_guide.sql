CREATE TABLE "guide_articles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"city_id" uuid NOT NULL,
	"place_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"summary" text,
	"description" text,
	"history" text,
	"images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"directions" text,
	"best_time" text,
	"duration" text,
	"site_condition" text,
	"safety" text,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unconfirmed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"editor_note" text,
	"last_reviewed_at" timestamp with time zone,
	"status" "content_status" DEFAULT 'draft' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guide_articles_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "guide_route_stops" (
	"id" uuid PRIMARY KEY NOT NULL,
	"route_id" uuid NOT NULL,
	"place_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"note" text,
	"is_ad" boolean DEFAULT false NOT NULL,
	CONSTRAINT "guide_route_stops_routeId_position_unique" UNIQUE("route_id","position")
);
--> statement-breakpoint
CREATE TABLE "guide_routes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"city_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"summary" text,
	"description" text,
	"duration" text,
	"status" "content_status" DEFAULT 'draft' NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guide_routes_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "guide_articles" ADD CONSTRAINT "guide_articles_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_articles" ADD CONSTRAINT "guide_articles_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_route_stops" ADD CONSTRAINT "guide_route_stops_route_id_guide_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."guide_routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_route_stops" ADD CONSTRAINT "guide_route_stops_place_id_places_id_fk" FOREIGN KEY ("place_id") REFERENCES "public"."places"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_routes" ADD CONSTRAINT "guide_routes_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "guide_articles_city_id_status_index" ON "guide_articles" USING btree ("city_id","status");--> statement-breakpoint
CREATE INDEX "guide_articles_place_id_index" ON "guide_articles" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "guide_route_stops_place_id_index" ON "guide_route_stops" USING btree ("place_id");--> statement-breakpoint
CREATE INDEX "guide_routes_city_id_status_index" ON "guide_routes" USING btree ("city_id","status");