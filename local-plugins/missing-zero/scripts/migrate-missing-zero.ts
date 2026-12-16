import "dotenv/config";
import { MongoClient, type Collection, type Document } from "mongodb";
import { migrateMissingRows, type MissingMongoDocument } from "../src/migration";

const pgUrl = process.env.DATABASE_URL;
const mongoUrl = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE;
if (!pgUrl || !mongoUrl || !databaseName) throw new Error("Defina DATABASE_URL, MONGODB_URI e MONGODB_DATABASE.");

type PgClient = { connect(): Promise<void>; query(sql: string): Promise<{ rows: any[] }>; end(): Promise<void> };
const loadModule = new Function("moduleName", "return import(moduleName)") as (moduleName: string) => Promise<{ Client: new (options: { connectionString: string }) => PgClient }>;
const { Client } = await loadModule("pg");
const pg = new Client({ connectionString: pgUrl });
const mongo = new MongoClient(mongoUrl);
await Promise.all([pg.connect(), mongo.connect()]);
try {
  const [habitants, states, ledger] = await Promise.all([
    pg.query("SELECT id, campaign_id, owner_id, name, status, lines, equipments, created_at, updated_at FROM missing_habitants ORDER BY id"),
    pg.query("SELECT id, campaign_id, active_scene, clues_bank, investigation_web, epiphany_history, created_at, updated_at FROM missing_campaign_states ORDER BY id"),
    pg.query("SELECT id, campaign_id, habitant_id, actor_role, actor_id, event_type, payload, created_at FROM missing_action_ledger ORDER BY id"),
  ]);
  const db = mongo.db(databaseName);
  const collection = (name: string) => db.collection<MissingMongoDocument & Document>(name) as unknown as Collection<MissingMongoDocument>;
  const result = await migrateMissingRows({
    habitants: habitants.rows, campaignStates: states.rows, ledger: ledger.rows,
    characterSheets: collection("character_sheets"), campaignSystemStates: collection("campaign_system_states"), sessionLogs: collection("session_logs"),
  });
  console.info(`MISSING migration complete. Inserted: ${JSON.stringify(result)}. Existing Mongo documents were preserved.`);
} finally {
  await Promise.all([pg.end(), mongo.close()]);
}
