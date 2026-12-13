ALTER TYPE "public"."platform_role" ADD VALUE 'staff';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "permissions" text[] DEFAULT '{}' NOT NULL;