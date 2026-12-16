import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { campaignInvites, campaigns, characterCampaigns, characters } from "@/lib/db/schema";
import { getCampaignAsMaster } from "@/lib/auth/campaign-access";
import {
  PluginManifestRepo,
  assertSafeFieldPath,
  type CampaignSystemStateDocument,
  type CharacterSheetDocument,
  type SessionLogDocument,
} from "@/lib/persistence";
import { validateAgainstJsonSchema, type JsonSchemaValidationIssue } from "./json-schema-validator";
import { PLUGIN_ID_REGEX } from "./storage";

const uuidSchema = z.string().uuid();
const FORBIDDEN_PATCH_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function isValidPluginId(id: string): boolean {
  return typeof id === "string" && PLUGIN_ID_REGEX.test(id);
}

export function isValidUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

export function mongoUnavailableResponse() {
  return NextResponse.json(
    {
      success: false,
      error: "Persistência de plugins indisponível (MongoDB não configurado).",
    },
    { status: 503 },
  );
}

export interface CampaignAccessResult {
  exists: boolean;
  hasAccess: boolean;
  isMaster: boolean;
  role: "master" | "player" | null;
}

export async function resolveCampaignAccess(
  campaignId: string,
  userId: string,
): Promise<CampaignAccessResult> {
  const [campaign] = await db
    .select({ id: campaigns.id, masterId: campaigns.masterId })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) {
    return { exists: false, hasAccess: false, isMaster: false, role: null };
  }

  if (campaign.masterId === userId) {
    return { exists: true, hasAccess: true, isMaster: true, role: "master" };
  }

  const masterMatch = await getCampaignAsMaster(campaignId, userId);
  if (masterMatch) {
    return { exists: true, hasAccess: true, isMaster: true, role: "master" };
  }

  const [invite] = await db
    .select({ id: campaignInvites.id })
    .from(campaignInvites)
    .where(
      and(
        eq(campaignInvites.campaignId, campaignId),
        eq(campaignInvites.userId, userId),
        eq(campaignInvites.revoked, false),
      ),
    )
    .limit(1);

  if (invite) {
    return { exists: true, hasAccess: true, isMaster: false, role: "player" };
  }

  const [approvedChar] = await db
    .select({ id: characterCampaigns.id })
    .from(characterCampaigns)
    .innerJoin(characters, eq(characterCampaigns.characterId, characters.id))
    .where(
      and(
        eq(characterCampaigns.campaignId, campaignId),
        eq(characterCampaigns.approvalStatus, "approved"),
        eq(characters.ownerId, userId),
      ),
    )
    .limit(1);

  if (approvedChar) {
    return { exists: true, hasAccess: true, isMaster: false, role: "player" };
  }

  return { exists: true, hasAccess: false, isMaster: false, role: null };
}

export interface CharacterSchemaCheckResult {
  valid: boolean;
  issues: JsonSchemaValidationIssue[];
}

export async function validatePayloadAgainstPluginCharacterSchema(
  pluginId: string,
  data: Record<string, unknown>,
  manifestRepo = new PluginManifestRepo(),
): Promise<CharacterSchemaCheckResult> {
  const manifestDoc = await manifestRepo.findLatestByPluginId(pluginId);
  if (!manifestDoc) {
    return { valid: true, issues: [] };
  }

  const rawManifest = manifestDoc.rawManifest as Record<string, unknown> | undefined;
  const schemaCandidate =
    manifestDoc.characterSchema ??
    (rawManifest &&
    typeof rawManifest.characterJsonSchema === "object" &&
    rawManifest.characterJsonSchema !== null
      ? (rawManifest.characterJsonSchema as Record<string, unknown>)
      : undefined);

  if (!schemaCandidate || Object.keys(schemaCandidate).length === 0) {
    return { valid: true, issues: [] };
  }

  const result = validateAgainstJsonSchema(data, schemaCandidate);
  return {
    valid: result.valid,
    issues: result.errors,
  };
}

function clonePlainObject(source: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_PATCH_KEYS.has(key)) continue;
    const value = Object.getOwnPropertyDescriptor(source, key)?.value;
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      copy[key] = clonePlainObject(value as Record<string, unknown>);
    } else if (Array.isArray(value)) {
      copy[key] = [...value];
    } else {
      copy[key] = value;
    }
  }
  return copy;
}

/**
 * Aplica um patch dot-notation seguro sobre um clone de `baseData`
 * para validar o documento resultante contra o JSON Schema antes de gravar no MongoDB.
 */
export function applySafeDataPatch(
  baseData: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const cloned = clonePlainObject(baseData);

  for (const [dotPath, value] of Object.entries(patch)) {
    assertSafeFieldPath(dotPath);
    const segments = dotPath.split(".");
    let cursor: Record<string, unknown> = cloned;

    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i];
      const current = Object.getOwnPropertyDescriptor(cursor, seg)?.value;
      if (typeof current !== "object" || current === null || Array.isArray(current)) {
        const nextObj: Record<string, unknown> = {};
        cursor[seg] = nextObj;
        cursor = nextObj;
      } else {
        cursor = current as Record<string, unknown>;
      }
    }

    const leaf = segments[segments.length - 1];
    cursor[leaf] = value;
  }

  return cloned;
}

export function serializeCharacterSheet(doc: CharacterSheetDocument) {
  return {
    id: doc._id,
    systemId: doc.systemId,
    schemaVersion: doc.schemaVersion,
    ownerId: doc.ownerId,
    campaignId: doc.campaignId,
    summary: doc.summary,
    data: doc.data,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
}

export function serializeCampaignSystemState(doc: CampaignSystemStateDocument) {
  return {
    id: doc._id,
    campaignId: doc.campaignId,
    systemId: doc.systemId,
    schemaVersion: doc.schemaVersion,
    state: doc.state,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
}

export function serializeSessionLog(doc: SessionLogDocument) {
  return {
    id: doc._id,
    campaignId: doc.campaignId,
    systemId: doc.systemId,
    actorType: doc.actorType,
    actorId: doc.actorId,
    actorName: doc.actorName,
    action: doc.action,
    description: doc.description,
    payload: doc.payload,
    createdById: doc.createdById,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  };
}
