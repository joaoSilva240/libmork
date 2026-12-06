const fs = require("node:fs");
const path = require("node:path");
const { Client } = require("pg");
require("dotenv").config({ path: ".env.local", quiet: true });
(async () => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL não está definida.");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  try {
    await client.connect();
    const result = await client.query("SELECT current_database() AS name");
    if (result.rows[0].name !== "libmork") throw new Error("O banco conectado não é libmork.");
    await client.query("BEGIN");
    try {
      await client.query(
        fs.readFileSync(path.resolve("drizzle/0032_character_banner.sql"), "utf8"),
      );
      await client.query("COMMIT");
      console.log("Banner do personagem habilitado em libmork.");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    await client.end();
  }
})().catch((error) => {
  console.error("Falha ao aplicar migration:", error.message);
  process.exitCode = 1;
});
