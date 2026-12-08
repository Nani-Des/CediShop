ALTER TABLE "orders" ADD COLUMN "customer_name" text NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_phone" text NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "customer_email" text;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "fulfillment" jsonb DEFAULT '{"pickup":{"enabled":true},"delivery":{"enabled":false,"feeMinor":0}}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "next_order_number" integer DEFAULT 1001 NOT NULL;