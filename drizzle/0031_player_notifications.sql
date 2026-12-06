CREATE TABLE IF NOT EXISTS "player_notifications" (
 "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
 "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "title" text NOT NULL,
 "body" text NOT NULL,
 "url" text NOT NULL,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "idx_player_notifications_user_created" ON "player_notifications" ("user_id", "created_at");
