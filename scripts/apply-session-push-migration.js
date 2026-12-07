const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
const { config } = require("dotenv");

config({ path: path.resolve(process.cwd(), ".env.local"), quiet: true });

const migrationPath = path.resolve(process.cwd(), "drizzle/0030_session_push_notifications.sql");

async function applyMigration() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL não está definida no ambiente nem em .env.local.");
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

    stage = "aplicar migration de notificações";
    await client.query(fs.readFileSync(migrationPath, "utf8"));
    await client.query(
      fs.readFileSync(path.resolve(process.cwd(), "drizzle/0031_player_notifications.sql"), "utf8"),
    );

    stage = "verificar objetos criados";
    const verification = await client.query(`
      SELECT
        to_regclass('public.player_notifications') IS NOT NULL AS history_table,
        to_regclass('public.push_subscriptions') IS NOT NULL AS push_table,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'campaign_sessions'
            AND column_name = 'reminder_sent_at'
        ) AS reminder_sent_at,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'campaign_sessions'
            AND column_name = 'reminder_claimed_at'
        ) AS reminder_claimed_at
    `);
    const result = verification.rows[0];
    if (
      !result.history_table ||
      !result.push_table ||
      !result.reminder_sent_at ||
      !result.reminder_claimed_at
    ) {
      throw new Error("A verificação não encontrou todos os objetos da migration.");
    }

    stage = "confirmar transação";
    await client.query("COMMIT");
    transactionStarted = false;
    console.log("Migration aplicada e verificada no banco libmork.");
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
