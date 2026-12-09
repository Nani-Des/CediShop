CREATE TYPE "public"."payment_status" AS ENUM('on_fulfillment', 'awaiting', 'paid');--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "payment_status" "payment_status" DEFAULT 'on_fulfillment' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "platform_fee_minor" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "payout" jsonb;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "payments" jsonb DEFAULT '{"online":false,"onFulfillment":true}'::jsonb NOT NULL;