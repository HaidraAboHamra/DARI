CREATE TYPE "public"."driver_plan" AS ENUM('daily', 'weekly', 'monthly');--> statement-breakpoint
CREATE TYPE "public"."driver_status" AS ENUM('pending', 'approved', 'suspended', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."ride_canceller" AS ENUM('rider', 'driver', 'staff');--> statement-breakpoint
CREATE TYPE "public"."ride_payment" AS ENUM('cash', 'wallet');--> statement-breakpoint
CREATE TYPE "public"."ride_status" AS ENUM('searching', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled', 'no_drivers');--> statement-breakpoint
CREATE TYPE "public"."vehicle_type" AS ENUM('moto', 'car', 'car_xl', 'truck');--> statement-breakpoint
CREATE TABLE "drivers" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"status" "driver_status" DEFAULT 'pending' NOT NULL,
	"note" text,
	"vehicle_type" "vehicle_type" NOT NULL,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"color" text NOT NULL,
	"plate" text NOT NULL,
	"photo_url" text,
	"license_url" text,
	"online" boolean DEFAULT false NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"last_seen_at" timestamp with time zone,
	"rating_sum" integer DEFAULT 0 NOT NULL,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"trips" integer DEFAULT 0 NOT NULL,
	"plan" "driver_plan",
	"plan_expires_at" timestamp with time zone,
	"reviewed_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ride_declines" (
	"ride_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ride_declines_ride_id_driver_id_pk" PRIMARY KEY("ride_id","driver_id")
);
--> statement-breakpoint
CREATE TABLE "rides" (
	"id" uuid PRIMARY KEY NOT NULL,
	"city_id" uuid NOT NULL,
	"rider_id" uuid NOT NULL,
	"driver_id" uuid,
	"key" text NOT NULL,
	"status" "ride_status" DEFAULT 'searching' NOT NULL,
	"vehicle_type" "vehicle_type" NOT NULL,
	"pickup_text" text NOT NULL,
	"pickup_lat" double precision NOT NULL,
	"pickup_lng" double precision NOT NULL,
	"dropoff_text" text NOT NULL,
	"dropoff_lat" double precision NOT NULL,
	"dropoff_lng" double precision NOT NULL,
	"distance_km" real NOT NULL,
	"minutes" integer NOT NULL,
	"fare" integer NOT NULL,
	"commission" integer DEFAULT 0 NOT NULL,
	"payment" "ride_payment" NOT NULL,
	"note" text,
	"pin" text NOT NULL,
	"share_token" text NOT NULL,
	"change" integer DEFAULT 0 NOT NULL,
	"search_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"accepted_at" timestamp with time zone,
	"arrived_at" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" "ride_canceller",
	"cancel_reason" text,
	"driver_rating" integer,
	"driver_comment" text,
	"rider_rating" integer,
	"sos_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rides_fare_positive" CHECK ("rides"."fare" > 0)
);
--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ride_declines" ADD CONSTRAINT "ride_declines_ride_id_rides_id_fk" FOREIGN KEY ("ride_id") REFERENCES "public"."rides"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ride_declines" ADD CONSTRAINT "ride_declines_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_rider_id_users_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rides" ADD CONSTRAINT "rides_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "drivers_status_online_vehicle_type_index" ON "drivers" USING btree ("status","online","vehicle_type");--> statement-breakpoint
CREATE UNIQUE INDEX "drivers_plate_live" ON "drivers" USING btree (upper("plate")) WHERE "drivers"."status" in ('pending', 'approved');--> statement-breakpoint
CREATE UNIQUE INDEX "rides_rider_id_key_index" ON "rides" USING btree ("rider_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "rides_share_token_index" ON "rides" USING btree ("share_token");--> statement-breakpoint
CREATE UNIQUE INDEX "rides_rider_active" ON "rides" USING btree ("rider_id") WHERE "rides"."status" in ('searching', 'accepted', 'arrived', 'in_progress');--> statement-breakpoint
CREATE UNIQUE INDEX "rides_driver_active" ON "rides" USING btree ("driver_id") WHERE "rides"."status" in ('accepted', 'arrived', 'in_progress');--> statement-breakpoint
CREATE INDEX "rides_status_vehicle_type_search_started_at_index" ON "rides" USING btree ("status","vehicle_type","search_started_at");--> statement-breakpoint
CREATE INDEX "rides_rider_id_id_index" ON "rides" USING btree ("rider_id","id");--> statement-breakpoint
CREATE INDEX "rides_driver_id_id_index" ON "rides" USING btree ("driver_id","id");