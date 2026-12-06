CREATE TABLE IF NOT EXISTS "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
	"endpoint" text NOT NULL UNIQUE,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_push_subscriptions_user" ON "push_subscriptions" USING btree ("user_id");
--> statement-breakpoint
ALTER TABLE "campaign_sessions" ADD COLUMN IF NOT EXISTS "reminder_sent_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "campaign_sessions" ADD COLUMN IF NOT EXISTS "reminder_claimed_at" timestamp with time zone;
