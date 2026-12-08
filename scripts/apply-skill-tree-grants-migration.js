const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { config } = require("dotenv");

config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });
if (!process.env.DATABASE_URL) {
  config({ path: path.resolve(process.cwd(), ".env"), quiet: true });
}

const migrationPath = path.resolve(
  process.cwd(),
  "drizzle/0035_skill_tree_grants_and_uses.sql",
);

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

    stage = "aplicar migration 0035 (grants da árvore e usos restantes)";
    await client.query(fs.readFileSync(migrationPath, "utf8"));

    stage = "verificar colunas e tabela criadas";
    const verification = await client.query(`
      SELECT
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'character_skill_nodes'
            AND column_name = 'uses_remaining'
        ) AS has_uses_remaining,
        EXISTS (
          SELECT 1 FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = 'character_skill_grants'
        ) AS has_character_skill_grants
    `);
    const result = verification.rows[0];
    if (!result.has_uses_remaining || !result.has_character_skill_grants) {
      throw new Error("A verificação não encontrou todas as estruturas da migration 0035.");
    }

    stage = "confirmar transação";
    await client.query("COMMIT");
    transactionStarted = false;
    console.log(
      "Migration 0035 (character_skill_grants e uses_remaining) aplicada e verificada no banco libmork.",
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
