CREATE TYPE "public"."order_payment" AS ENUM('cash', 'wallet');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment" "order_payment" DEFAULT 'cash' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "commission" integer DEFAULT 0 NOT NULL;