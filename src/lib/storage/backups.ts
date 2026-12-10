// =============================================================================
// Libmork — Backups & Snapshots Exportáveis (Campanhas e Fichas)
// =============================================================================
// Serializa em JSON canônico identado (otimizado para deduplicação Xet no HF S3)
// e armazena em prefixo privado `backups/` (bloqueado na rota pública).
// =============================================================================

import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  campaignAssets,
  campaignAudioTracks,
  campaigns,
  characterCampaigns,
  characterConditions,
  characterItems,
  characters,
  characterSkillGrants,
  characterSkillNodes,
  characterSkills,
  characterSpells,
  establishments,
  libraryDocuments,
  mapPins,
  npcCampaigns,
  npcPins,
  npcs,
  worlds,
} from "@/lib/db/schema";
import { getStorageProvider, type StorageGetResult } from "./index";

const BACKUP_FILENAME_REGEX = /^[a-zA-Z0-9._-]+\.json$/;

export interface BackupEntrySummary {
  filename: string;
  key: string;
  size: number;
  lastModified: string | null;
}

export interface CreatedBackupSummary {
  filename: string;
  key: string;
  size: number;
  createdAt: string;
  counts: Record<string, number>;
}

/**
 * Valida estritamente o nome de um arquivo de backup JSON contra path traversal.
 */
export function isValidBackupFilename(filename: string | null | undefined): boolean {
  if (!filename || typeof filename !== "string") return false;
  if (filename.includes("..") || filename.includes("/") || filename.includes("\\")) return false;
  return BACKUP_FILENAME_REGEX.test(filename);
}

/**
 * Gera nome determinístico e seguro de snapshot JSON com timestamp UTC.
 */
export function buildBackupFilename(date: Date = new Date()): string {
  const isoSlug = date.toISOString().replace(/[:.]/g, "-");
  return `backup-${isoSlug}.json`;
}

function assertSafeId(id: string): string {
  const clean = (id || "").trim();
  if (!clean || !/^[a-zA-Z0-9_-]+$/.test(clean)) {
    throw new Error("Identificador inválido para backup");
  }
  return clean;
}

function getCampaignBackupPrefix(campaignId: string): string {
  return `backups/campaigns/${assertSafeId(campaignId)}/`;
}

function getCharacterBackupPrefix(characterId: string): string {
  return `backups/characters/${assertSafeId(characterId)}/`;
}

/**
 * Monta o snapshot JSON completo de uma campanha e suas entidades relacionadas.
 */
export async function buildCampaignBackupSnapshot(campaignId: string) {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);

  if (!campaign) return null;

  const [
    campaignWorlds,
    assets,
    audioTracks,
    docs,
    charLinks,
    npcLinks,
  ] = await Promise.all([
    db.select().from(worlds).where(eq(worlds.campaignId, campaignId)),
    db.select().from(campaignAssets).where(eq(campaignAssets.campaignId, campaignId)),
    db.select().from(campaignAudioTracks).where(eq(campaignAudioTracks.campaignId, campaignId)),
    db.select().from(libraryDocuments).where(eq(libraryDocuments.campaignId, campaignId)),
    db.select().from(characterCampaigns).where(eq(characterCampaigns.campaignId, campaignId)),
    db.select().from(npcCampaigns).where(eq(npcCampaigns.campaignId, campaignId)),
  ]);

  const worldIds = campaignWorlds.map((w) => w.id);
  const linkedCharIds = [...new Set(charLinks.map((c) => c.characterId))];
  const linkedNpcIds = [...new Set(npcLinks.map((n) => n.npcId))];

  const [worldMapPins, worldEstablishments, worldNpcs, campaignLinkedNpcs, linkedCharacters] =
    await Promise.all([
      worldIds.length > 0
        ? db.select().from(mapPins).where(inArray(mapPins.worldId, worldIds))
        : Promise.resolve([]),
      worldIds.length > 0
        ? db.select().from(establishments).where(inArray(establishments.worldId, worldIds))
        : Promise.resolve([]),
      worldIds.length > 0
        ? db.select().from(npcs).where(inArray(npcs.worldId, worldIds))
        : Promise.resolve([]),
      linkedNpcIds.length > 0
        ? db.select().from(npcs).where(inArray(npcs.id, linkedNpcIds))
        : Promise.resolve([]),
      linkedCharIds.length > 0
        ? db.select().from(characters).where(inArray(characters.id, linkedCharIds))
        : Promise.resolve([]),
    ]);

  // Mescla NPCs de mundos + vinculados na campanha sem duplicar
  const npcById = new Map<string, (typeof worldNpcs)[number]>();
  for (const n of worldNpcs) npcById.set(n.id, n);
  for (const n of campaignLinkedNpcs) npcById.set(n.id, n);
  const allNpcs = Array.from(npcById.values());
  const allNpcIds = allNpcs.map((n) => n.id);

  const allNpcPins =
    allNpcIds.length > 0
      ? await db.select().from(npcPins).where(inArray(npcPins.npcId, allNpcIds))
      : [];

  const exportedAt = new Date().toISOString();

  return {
    schemaVersion: 1 as const,
    exportedAt,
    type: "campaign" as const,
    campaignId: campaign.id,
    campaignName: campaign.name,
    counts: {
      worlds: campaignWorlds.length,
      npcs: allNpcs.length,
      assets: assets.length,
      characters: linkedCharacters.length,
      documents: docs.length,
    },
    data: {
      campaign,
      worlds: campaignWorlds,
      mapPins: worldMapPins,
      establishments: worldEstablishments,
      npcs: allNpcs,
      npcPins: allNpcPins,
      assets,
      audioTracks,
      libraryDocuments: docs,
      characterCampaigns: charLinks,
      characters: linkedCharacters,
    },
  };
}

/**
 * Gera e salva um backup JSON da campanha no StorageProvider configurado.
 */
export async function createCampaignBackup(campaignId: string): Promise<CreatedBackupSummary> {
  const snapshot = await buildCampaignBackupSnapshot(campaignId);
  if (!snapshot) {
    throw new Error("Campanha não encontrada");
  }

  const filename = buildBackupFilename(new Date(snapshot.exportedAt));
  const key = `${getCampaignBackupPrefix(campaignId)}${filename}`;
  const body = Buffer.from(JSON.stringify(snapshot, null, 2), "utf-8");

  await getStorageProvider().putObject({
    key,
    body,
    contentType: "application/json",
    cacheControl: "private, no-store",
  });

  return {
    filename,
    key,
    size: body.byteLength,
    createdAt: snapshot.exportedAt,
    counts: snapshot.counts,
  };
}

/**
 * Lista todos os backups JSON salvos de uma campanha (mais recente primeiro).
 */
export async function listCampaignBackups(campaignId: string): Promise<BackupEntrySummary[]> {
  const prefix = getCampaignBackupPrefix(campaignId);
  const objects = await getStorageProvider().listObjects(prefix);

  return objects
    .filter((obj) => obj.key.endsWith(".json"))
    .map((obj) => ({
      filename: obj.key.slice(prefix.length),
      key: obj.key,
      size: obj.size,
      lastModified: obj.lastModified ? obj.lastModified.toISOString() : null,
    }))
    .filter((entry) => isValidBackupFilename(entry.filename));
}

/**
 * Obtém o stream de leitura de um backup específico da campanha.
 */
export async function getCampaignBackupStream(
  campaignId: string,
  filename: string,
): Promise<StorageGetResult | null> {
  if (!isValidBackupFilename(filename)) {
    throw new Error("Nome de arquivo de backup inválido");
  }
  const key = `${getCampaignBackupPrefix(campaignId)}${filename}`;
  return getStorageProvider().getObject(key);
}

/**
 * Exclui um backup específico da campanha.
 */
export async function deleteCampaignBackup(campaignId: string, filename: string): Promise<void> {
  if (!isValidBackupFilename(filename)) {
    throw new Error("Nome de arquivo de backup inválido");
  }
  const key = `${getCampaignBackupPrefix(campaignId)}${filename}`;
  await getStorageProvider().deleteObject(key);
}

/**
 * Monta o snapshot JSON completo de uma ficha de personagem e seus vínculos.
 */
export async function buildCharacterBackupSnapshot(characterId: string) {
  const [character] = await db
    .select()
    .from(characters)
    .where(eq(characters.id, characterId))
    .limit(1);

  if (!character) return null;

  const [
    linkedItems,
    linkedSpells,
    linkedSkills,
    linkedConditions,
    skillNodes,
    skillGrants,
  ] = await Promise.all([
    db.select().from(characterItems).where(eq(characterItems.characterId, characterId)),
    db.select().from(characterSpells).where(eq(characterSpells.characterId, characterId)),
    db.select().from(characterSkills).where(eq(characterSkills.characterId, characterId)),
    db.select().from(characterConditions).where(eq(characterConditions.characterId, characterId)),
    db.select().from(characterSkillNodes).where(eq(characterSkillNodes.characterId, characterId)),
    db.select().from(characterSkillGrants).where(eq(characterSkillGrants.characterId, characterId)),
  ]);

  const exportedAt = new Date().toISOString();

  return {
    schemaVersion: 1 as const,
    exportedAt,
    type: "character" as const,
    characterId: character.id,
    characterName: character.name,
    counts: {
      items: linkedItems.length,
      spells: linkedSpells.length,
      skills: linkedSkills.length,
      conditions: linkedConditions.length,
      skillNodes: skillNodes.length,
      skillGrants: skillGrants.length,
    },
    data: {
      character,
      items: linkedItems,
      spells: linkedSpells,
      skills: linkedSkills,
      conditions: linkedConditions,
      skillNodes,
      skillGrants,
    },
  };
}

/**
 * Gera e salva um snapshot JSON da ficha do personagem.
 */
export async function createCharacterBackup(characterId: string): Promise<CreatedBackupSummary> {
  const snapshot = await buildCharacterBackupSnapshot(characterId);
  if (!snapshot) {
    throw new Error("Personagem não encontrado");
  }

  const filename = buildBackupFilename(new Date(snapshot.exportedAt));
  const key = `${getCharacterBackupPrefix(characterId)}${filename}`;
  const body = Buffer.from(JSON.stringify(snapshot, null, 2), "utf-8");

  await getStorageProvider().putObject({
    key,
    body,
    contentType: "application/json",
    cacheControl: "private, no-store",
  });

  return {
    filename,
    key,
    size: body.byteLength,
    createdAt: snapshot.exportedAt,
    counts: snapshot.counts,
  };
}

/**
 * Lista os backups salvos de uma ficha de personagem.
 */
export async function listCharacterBackups(characterId: string): Promise<BackupEntrySummary[]> {
  const prefix = getCharacterBackupPrefix(characterId);
  const objects = await getStorageProvider().listObjects(prefix);

  return objects
    .filter((obj) => obj.key.endsWith(".json"))
    .map((obj) => ({
      filename: obj.key.slice(prefix.length),
      key: obj.key,
      size: obj.size,
      lastModified: obj.lastModified ? obj.lastModified.toISOString() : null,
    }))
    .filter((entry) => isValidBackupFilename(entry.filename));
}

/**
 * Obtém o stream de download de um backup específico da ficha do personagem.
 */
export async function getCharacterBackupStream(
  characterId: string,
  filename: string,
): Promise<StorageGetResult | null> {
  if (!isValidBackupFilename(filename)) {
    throw new Error("Nome de arquivo de backup inválido");
  }
  const key = `${getCharacterBackupPrefix(characterId)}${filename}`;
  return getStorageProvider().getObject(key);
}
