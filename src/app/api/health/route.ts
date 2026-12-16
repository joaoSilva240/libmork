import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isMongoConfigured, pingMongo } from "@/lib/db/mongo";
import { sql } from "drizzle-orm";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

type HealthCheckEntry = {
  ok: boolean;
  configured?: boolean;
  latencyMs?: number;
  error?: string;
};

export async function GET() {
  const checks: Record<string, HealthCheckEntry> = {};

  const dbStart = Date.now();
  try {
    await db.execute(sql`SELECT 1`);
    checks.database = { ok: true, latencyMs: Date.now() - dbStart };
  } catch (error) {
    checks.database = { ok: false, error: error instanceof Error ? error.message : "Unknown" };
    logger.error({ err: error }, "Health check: database failed");
  }

  if (isMongoConfigured()) {
    const mongoStart = Date.now();
    try {
      const mongoResult = await pingMongo();
      if (mongoResult.ok) {
        checks.mongodb = { ok: true, configured: true, latencyMs: mongoResult.latencyMs };
      } else {
        const message = mongoResult.error ?? "Unknown";
        checks.mongodb = {
          ok: false,
          configured: true,
          latencyMs: mongoResult.latencyMs,
          error: message,
        };
        logger.error({ err: message }, "Health check: mongodb failed");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown";
      checks.mongodb = {
        ok: false,
        configured: true,
        latencyMs: Date.now() - mongoStart,
        error: message,
      };
      logger.error({ err: error }, "Health check: mongodb failed");
    }
  } else {
    checks.mongodb = { ok: true, configured: false };
  }

  const allOk = Object.values(checks).every((c) => c.ok);

  return NextResponse.json(
    {
      status: allOk ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      version: "0.1.0",
      checks,
    },
    { status: allOk ? 200 : 503 },
  );
}
