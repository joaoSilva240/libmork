import { sendNotification, setVapidDetails } from "web-push";
import { and, eq, isNull, lte, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaignSessions,
  campaigns,
  characterCampaigns,
  characters,
  pushSubscriptions,
  playerNotifications,
  sessionCandidates,
} from "@/lib/db/schema";
import { logger } from "@/lib/logger";

type PushPayload = { title: string; body: string; url: string; tag: string };

function vapidConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function getVapidPublicKey() {
  return vapidConfigured() ? (process.env.VAPID_PUBLIC_KEY ?? null) : null;
}

function configureVapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@libmork.com", publicKey, privateKey);
  return true;
}

export async function sendToUsers(userIds: string[], payload: PushPayload) {
  if (!userIds.length) return;
  await db.insert(playerNotifications).values(
    [...new Set(userIds)].map((userId) => ({
      userId,
      title: payload.title,
      body: payload.body,
      url: payload.url,
    })),
  );
  if (!configureVapid()) return;
  const subscriptions = await db
    .select()
    .from(pushSubscriptions)
    .where(inArray(pushSubscriptions.userId, [...new Set(userIds)]));
  let deliveryFailed = false;
  await Promise.all(
    subscriptions.map(async (subscription) => {
      try {
        await sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(payload),
        );
      } catch (error) {
        const statusCode = (error as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id));
        } else {
          deliveryFailed = true;
          logger.warn({ err: error, userId: subscription.userId }, "Falha ao enviar push");
        }
      }
    }),
  );
  if (deliveryFailed) throw new Error("Uma ou mais notificações push não foram entregues");
}

/** Notify the approved players of a campaign when its invitation is published. */
export async function notifyNewSession(sessionId: string) {
  const [session] = await db
    .select({
      id: campaignSessions.id,
      campaignId: campaignSessions.campaignId,
      campaignName: campaigns.name,
      masterId: campaignSessions.masterId,
      status: campaignSessions.status,
      maxSlots: campaignSessions.maxSlots,
    })
    .from(campaignSessions)
    .innerJoin(campaigns, eq(campaignSessions.campaignId, campaigns.id))
    .where(eq(campaignSessions.id, sessionId))
    .limit(1);
  if (!session || session.status !== "proposed") return;

  const [acceptedRows, enrolledRows] = await Promise.all([
    db
      .select({ userId: sessionCandidates.userId })
      .from(sessionCandidates)
      .where(
        and(eq(sessionCandidates.sessionId, session.id), eq(sessionCandidates.status, "accepted")),
      ),
    db
      .select({ userId: characters.ownerId })
      .from(characterCampaigns)
      .innerJoin(characters, eq(characterCampaigns.characterId, characters.id))
      .where(
        and(
          eq(characterCampaigns.campaignId, session.campaignId),
          eq(characterCampaigns.approvalStatus, "approved"),
        ),
      ),
  ]);
  const userIds = [...new Set(enrolledRows.map((row) => row.userId))];
  if (!userIds.length) return;
  const slots = Math.max(0, session.maxSlots - acceptedRows.length);
  if (slots === 0) return;
  await sendToUsers(
    userIds.filter((userId) => userId !== session.masterId),
    {
      title: "Nova sessão disponível",
      body: `${session.campaignName}: uma nova sessão foi lançada com ${slots} vaga(s) disponível(is).`,
      url: `/player?tab=campaigns&view=sessoes&session=${session.id}`,
      tag: `session-proposed-${session.id}`,
    },
  );
}

/** Send due reminders once, only to players accepted for that confirmed session. */
export async function dispatchDueSessionReminders(now = new Date()) {
  if (!configureVapid()) return;
  const staleClaimBefore = new Date(now.getTime() - 5 * 60_000);
  const claimed = await db
    .update(campaignSessions)
    .set({ reminderClaimedAt: now })
    .where(
      and(
        eq(campaignSessions.status, "confirmed"),
        lte(campaignSessions.scheduledAt, now),
        isNull(campaignSessions.reminderSentAt),
        or(
          isNull(campaignSessions.reminderClaimedAt),
          lte(campaignSessions.reminderClaimedAt, staleClaimBefore),
        ),
      ),
    )
    .returning({ id: campaignSessions.id, campaignId: campaignSessions.campaignId });

  for (const session of claimed) {
    try {
      const [campaign] = await db
        .select({ name: campaigns.name })
        .from(campaigns)
        .where(eq(campaigns.id, session.campaignId))
        .limit(1);
      const candidates = await db
        .select({ userId: sessionCandidates.userId })
        .from(sessionCandidates)
        .where(
          and(
            eq(sessionCandidates.sessionId, session.id),
            eq(sessionCandidates.status, "accepted"),
          ),
        );
      await sendToUsers(
        candidates.map((candidate) => candidate.userId),
        {
          title: "Sua sessão começa agora",
          body: campaign?.name ?? "A sessão confirmada está começando.",
          url: `/player?tab=campaigns&view=sessoes&session=${session.id}`,
          tag: `session-start-${session.id}`,
        },
      );
      await db
        .update(campaignSessions)
        .set({ reminderSentAt: now, reminderClaimedAt: null })
        .where(eq(campaignSessions.id, session.id));
    } catch (error) {
      await db
        .update(campaignSessions)
        .set({ reminderClaimedAt: null })
        .where(eq(campaignSessions.id, session.id));
      logger.error({ err: error, sessionId: session.id }, "Falha ao enviar lembrete da sessão");
    }
  }
}

export async function notifyCharacterXp(
  userId: string,
  characterId: string,
  name: string,
  amount: number,
  url = `/player/characters/${characterId}/sheet`,
) {
  try {
    await sendToUsers([userId], {
      title: "XP recebido",
      body: `${name} recebeu ${amount} XP.`,
      url,
      tag: `xp-${characterId}`,
    });
  } catch (error) {
    logger.error({ err: error, characterId }, "Falha ao notificar XP recebido");
  }
}
