-- =============================================================================
-- Migration 0035: Rastreamento de Grants da Árvore e Usos Restantes por Descanso
-- 100% idempotente (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
-- =============================================================================

ALTER TABLE "character_skill_nodes"
  ADD COLUMN IF NOT EXISTS "uses_remaining" integer;

CREATE TABLE IF NOT EXISTS "character_skill_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "character_id" uuid NOT NULL REFERENCES "characters"("id") ON DELETE CASCADE,
  "node_id" uuid NOT NULL REFERENCES "skill_tree_nodes"("id") ON DELETE CASCADE,
  "grant_type" varchar(20) NOT NULL,
  "target_id" uuid NOT NULL,
  "quantity" integer NOT NULL DEFAULT 1,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_char_skill_grants_char"
  ON "character_skill_grants" ("character_id");

CREATE INDEX IF NOT EXISTS "idx_char_skill_grants_node"
  ON "character_skill_grants" ("node_id");

CREATE UNIQUE INDEX IF NOT EXISTS "idx_char_skill_grants_unique"
  ON "character_skill_grants" ("character_id", "node_id", "grant_type", "target_id");
