import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { playerNotifications } from "@/lib/db/schema";

export async function GET() {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ success: false }, { status: 401 });
  const data = await db
    .select()
    .from(playerNotifications)
    .where(eq(playerNotifications.userId, session.user.id))
    .orderBy(desc(playerNotifications.createdAt))
    .limit(100);
  return NextResponse.json({ success: true, data });
}
