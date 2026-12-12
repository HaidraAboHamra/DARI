CREATE TYPE "public"."layout_kind" AS ENUM('hall', 'bus', 'restaurant');--> statement-breakpoint
CREATE TYPE "public"."seat_state" AS ENUM('sold', 'assigned', 'blocked');--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'seating';--> statement-breakpoint
ALTER TYPE "public"."merchant_service" ADD VALUE 'guest_seating';--> statement-breakpoint
CREATE TABLE "business_service_switches" (
	"business_id" uuid NOT NULL,
	"service" "merchant_service" NOT NULL,
	"enabled" boolean NOT NULL,
	"note" text,
	"updated_by_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_service_switches_business_id_service_pk" PRIMARY KEY("business_id","service")
);
--> statement-breakpoint
CREATE TABLE "event_seats" (
	"event_id" uuid NOT NULL,
	"seat_key" text NOT NULL,
	"state" "seat_state" NOT NULL,
	"ticket_id" uuid,
	"guest_name" text,
	"guest_phone" text,
	"note" text,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_seats_event_id_seat_key_pk" PRIMARY KEY("event_id","seat_key")
);
--> statement-breakpoint
CREATE TABLE "venue_layouts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "layout_kind" NOT NULL,
	"layout" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "layout" jsonb;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "layout_kind" "layout_kind";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "seat_selection" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "seats" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "business_service_switches" ADD CONSTRAINT "business_service_switches_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "business_service_switches" ADD CONSTRAINT "business_service_switches_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_seats" ADD CONSTRAINT "event_seats_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_seats" ADD CONSTRAINT "event_seats_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_seats" ADD CONSTRAINT "event_seats_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_layouts" ADD CONSTRAINT "venue_layouts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_seats_ticket_id_index" ON "event_seats" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "venue_layouts_business_id_index" ON "venue_layouts" USING btree ("business_id");