-- =============================================================================
-- Migration 0034: Árvore de Habilidades de Classe (Skill Trees Interativas)
-- 100% idempotente (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
-- =============================================================================

ALTER TABLE "characters"
  ADD COLUMN IF NOT EXISTS "bonus_skill_points" integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "class_skill_trees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "class_id" uuid NOT NULL REFERENCES "rpg_classes"("id") ON DELETE CASCADE,
  "campaign_id" uuid REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "name" varchar(150) NOT NULL,
  "description" text,
  "layout_mode" varchar(20) NOT NULL DEFAULT 'radial',
  "points_per_level" integer NOT NULL DEFAULT 1,
  "points_by_level" jsonb,
  "is_published" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_skill_trees_class" ON "class_skill_trees" ("class_id");
CREATE INDEX IF NOT EXISTS "idx_skill_trees_campaign" ON "class_skill_trees" ("campaign_id");

CREATE TABLE IF NOT EXISTS "ability_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "campaign_id" uuid REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "name" varchar(120) NOT NULL,
  "description" text,
  "icon" varchar(60) NOT NULL DEFAULT 'Sparkles',
  "category" varchar(30) NOT NULL DEFAULT 'offensive',
  "activation_type" varchar(20) NOT NULL DEFAULT 'passive',
  "resource_config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "effects" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_ability_templates_campaign" ON "ability_templates" ("campaign_id");

CREATE TABLE IF NOT EXISTS "skill_tree_nodes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tree_id" uuid NOT NULL REFERENCES "class_skill_trees"("id") ON DELETE CASCADE,
  "template_id" uuid REFERENCES "ability_templates"("id") ON DELETE SET NULL,
  "slug" varchar(100) NOT NULL,
  "name" varchar(120) NOT NULL,
  "description" text,
  "icon" varchar(60) NOT NULL DEFAULT 'Sparkles',
  "node_type" varchar(20) NOT NULL DEFAULT 'minor',
  "branch_name" varchar(80),
  "branch_color" varchar(30) NOT NULL DEFAULT '#8b5cf6',
  "x" real NOT NULL DEFAULT 0,
  "y" real NOT NULL DEFAULT 0,
  "tier" integer NOT NULL DEFAULT 1,
  "min_level" integer NOT NULL DEFAULT 1,
  "point_cost" integer NOT NULL DEFAULT 1,
  "max_rank" integer NOT NULL DEFAULT 1,
  "exclusive_group" varchar(80),
  "prerequisite_mode" varchar(10) NOT NULL DEFAULT 'any',
  "activation_type" varchar(20) NOT NULL DEFAULT 'passive',
  "resource_config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "effects" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_skill_tree_nodes_tree" ON "skill_tree_nodes" ("tree_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_skill_tree_nodes_tree_slug"
  ON "skill_tree_nodes" ("tree_id", "slug");

CREATE TABLE IF NOT EXISTS "skill_tree_edges" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tree_id" uuid NOT NULL REFERENCES "class_skill_trees"("id") ON DELETE CASCADE,
  "source_node_id" uuid NOT NULL REFERENCES "skill_tree_nodes"("id") ON DELETE CASCADE,
  "target_node_id" uuid NOT NULL REFERENCES "skill_tree_nodes"("id") ON DELETE CASCADE,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_skill_tree_edges_tree" ON "skill_tree_edges" ("tree_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_skill_tree_edges_unique"
  ON "skill_tree_edges" ("tree_id", "source_node_id", "target_node_id");

CREATE TABLE IF NOT EXISTS "character_skill_nodes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "character_id" uuid NOT NULL REFERENCES "characters"("id") ON DELETE CASCADE,
  "tree_id" uuid NOT NULL REFERENCES "class_skill_trees"("id") ON DELETE CASCADE,
  "node_id" uuid NOT NULL REFERENCES "skill_tree_nodes"("id") ON DELETE CASCADE,
  "rank" integer NOT NULL DEFAULT 1,
  "unlocked_at_level" integer NOT NULL DEFAULT 1,
  "locked_permanent" boolean NOT NULL DEFAULT true,
  "unlocked_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_char_skill_nodes_char" ON "character_skill_nodes" ("character_id");
CREATE UNIQUE INDEX IF NOT EXISTS "idx_char_skill_nodes_unique"
  ON "character_skill_nodes" ("character_id", "node_id");
