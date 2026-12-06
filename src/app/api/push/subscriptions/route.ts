import { and, eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { getVapidPublicKey } from "@/lib/server/push-notifications";

export async function GET() {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ success: false }, { status: 401 });
  const [subscription] = await db
    .select({ id: pushSubscriptions.id })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, session.user.id))
    .limit(1);
  return NextResponse.json({
    success: true,
    data: { publicKey: getVapidPublicKey(), enabled: Boolean(subscription) },
  });
}

export async function POST(request: NextRequest) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ success: false }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ success: false, error: "Assinatura inválida" }, { status: 400 });
  }
  const subscription = body as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
  };
  if (
    typeof subscription.endpoint !== "string" ||
    !subscription.endpoint.startsWith("https://") ||
    typeof subscription.keys?.p256dh !== "string" ||
    typeof subscription.keys?.auth !== "string"
  ) {
    return NextResponse.json({ success: false, error: "Assinatura inválida" }, { status: 400 });
  }
  await db
    .insert(pushSubscriptions)
    .values({
      userId: session.user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: {
        userId: session.user.id,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
    });
  return NextResponse.json({ success: true });
}

export async function DELETE(request: NextRequest) {
  const session = await requireAuth();
  if (!session) return NextResponse.json({ success: false }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const endpoint =
    body && typeof body === "object" ? (body as { endpoint?: unknown }).endpoint : undefined;
  if (typeof endpoint !== "string") {
    return NextResponse.json({ success: false, error: "Endpoint inválido" }, { status: 400 });
  }
  await db
    .delete(pushSubscriptions)
    .where(
      and(eq(pushSubscriptions.userId, session.user.id), eq(pushSubscriptions.endpoint, endpoint)),
    );
  return NextResponse.json({ success: true });
}
