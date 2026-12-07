const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { config } = require("dotenv");

config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });
if (!process.env.DATABASE_URL) {
  config({ path: path.resolve(process.cwd(), ".env"), quiet: true });
}

const migrationPath = path.resolve(process.cwd(), "drizzle/0034_class_skill_trees.sql");

async function applyMigration() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL não está definida no ambiente, em .env.local nem em .env.");
  }
  if (!fs.existsSync(migrationPath)) {
    throw new Error(`Migration não encontrada: ${migrationPath}`);
  }

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  let connected = false;
  let transactionStarted = false;
  let stage = "conectar ao banco";

  try {
    await client.connect();
    connected = true;

    stage = "confirmar o banco de destino";
    const database = await client.query("SELECT current_database() AS name");
    const databaseName = database.rows[0]?.name;
    if (databaseName !== "libmork") {
      throw new Error(`Banco conectado: ${databaseName ?? "desconhecido"}; esperado: libmork.`);
    }

    stage = "iniciar transação";
    await client.query("BEGIN");
    transactionStarted = true;

    stage = "aplicar migration 0034 (árvore de habilidades de classe)";
    await client.query(fs.readFileSync(migrationPath, "utf8"));

    stage = "verificar tabelas e colunas criadas";
    const verification = await client.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'characters'
            AND column_name = 'bonus_skill_points'
        ) AS characters_bonus_skill_points,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'class_skill_trees'
        ) AS has_class_skill_trees,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'ability_templates'
        ) AS has_ability_templates,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'skill_tree_nodes'
        ) AS has_skill_tree_nodes,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'skill_tree_edges'
        ) AS has_skill_tree_edges,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'character_skill_nodes'
        ) AS has_character_skill_nodes
    `);
    const result = verification.rows[0];
    if (
      !result.characters_bonus_skill_points ||
      !result.has_class_skill_trees ||
      !result.has_ability_templates ||
      !result.has_skill_tree_nodes ||
      !result.has_skill_tree_edges ||
      !result.has_character_skill_nodes
    ) {
      throw new Error("A verificação não encontrou todas as estruturas da migration 0034.");
    }

    stage = "confirmar transação";
    await client.query("COMMIT");
    transactionStarted = false;
    console.log(
      "Migration 0034 (árvores de habilidades de classe) aplicada e verificada no banco libmork.",
    );
  } catch (error) {
    if (transactionStarted && connected) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Falha ao ${stage}${code ? ` (código ${code})` : ""}: ${message}`);
  } finally {
    if (connected) await client.end();
  }
}

applyMigration().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
