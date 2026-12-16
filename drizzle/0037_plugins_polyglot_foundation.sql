-- =============================================================================
-- Migration 0037: Fundação de Plugins & Persistência Poliglota (Issue #118)
-- 100% idempotente (CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
-- =============================================================================

ALTER TABLE "campaigns"
  ALTER COLUMN "rules_engine" TYPE varchar(64);

ALTER TABLE "campaigns"
  ALTER COLUMN "theme" TYPE varchar(120);

ALTER TABLE "library_documents"
  ADD COLUMN IF NOT EXISTS "system_id" varchar(64);

ALTER TABLE "library_documents"
  ADD COLUMN IF NOT EXISTS "plugin_doc_key" varchar(100);

CREATE INDEX IF NOT EXISTS "idx_library_doc_system"
  ON "library_documents" ("system_id");

CREATE TABLE IF NOT EXISTS "installed_plugins" (
  "id" varchar(64) PRIMARY KEY NOT NULL,
  "version" varchar(32) NOT NULL,
  "sdk_version" varchar(32) NOT NULL DEFAULT '1.0.0',
  "enabled" boolean NOT NULL DEFAULT true,
  "is_builtin" boolean NOT NULL DEFAULT false,
  "source_type" varchar(30) NOT NULL DEFAULT 'registry',
  "source_url" text,
  "checksum_sha256" varchar(64),
  "installed_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "installed_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_installed_plugins_enabled"
  ON "installed_plugins" ("enabled");

CREATE INDEX IF NOT EXISTS "idx_installed_plugins_source_type"
  ON "installed_plugins" ("source_type");

CREATE TABLE IF NOT EXISTS "plugin_document_bindings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "plugin_id" varchar(64) NOT NULL REFERENCES "installed_plugins"("id") ON DELETE CASCADE,
  "doc_key" varchar(100) NOT NULL,
  "library_document_id" uuid REFERENCES "library_documents"("id") ON DELETE SET NULL,
  "campaign_id" uuid REFERENCES "campaigns"("id") ON DELETE CASCADE,
  "bound_by_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_plugin_doc_bindings_plugin"
  ON "plugin_document_bindings" ("plugin_id");

CREATE INDEX IF NOT EXISTS "idx_plugin_doc_bindings_library_doc"
  ON "plugin_document_bindings" ("library_document_id");

CREATE INDEX IF NOT EXISTS "idx_plugin_doc_bindings_campaign"
  ON "plugin_document_bindings" ("campaign_id");

CREATE UNIQUE INDEX IF NOT EXISTS "idx_plugin_doc_bindings_plugin_doc_campaign"
  ON "plugin_document_bindings" ("plugin_id", "doc_key", "campaign_id");

CREATE UNIQUE INDEX IF NOT EXISTS "idx_plugin_doc_bindings_global_unique"
  ON "plugin_document_bindings" ("plugin_id", "doc_key")
  WHERE "campaign_id" IS NULL;

CREATE TABLE IF NOT EXISTS "character_registry" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "owner_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "system_id" varchar(64) NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_character_registry_owner"
  ON "character_registry" ("owner_id");

CREATE INDEX IF NOT EXISTS "idx_character_registry_system"
  ON "character_registry" ("system_id");

CREATE INDEX IF NOT EXISTS "idx_character_registry_owner_system"
  ON "character_registry" ("owner_id", "system_id");
