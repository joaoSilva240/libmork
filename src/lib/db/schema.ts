// =============================================================================
// Libmork — Schema Drizzle ORM (Modelo de Dados v0.7)
// =============================================================================
// Referência: docs/01-analise-de-requisitos.md § 7. Modelo de Dados Preliminar
// =============================================================================

import { relations } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
  real,
  primaryKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// =============================================================================
// NÚCLEO
// =============================================================================

/**
 * USER — Conta de usuário do sistema.
 * Referência: D-09 (autenticação), D-44 (cookies HTTP-only)
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  oauthProvider: varchar("oauth_provider", { length: 20 }).notNull().default("local"),
  displayName: varchar("display_name", { length: 100 }).notNull(),
  masterName: varchar("master_name", { length: 100 }),
  masterAvatar: varchar("master_avatar", { length: 500 }),
  masterBio: text("master_bio"),
  masterBannerUrl: varchar("master_banner_url", { length: 500 }),
  role: varchar("role", { length: 20 }).notNull().default("player"),
  shadowPoints: integer("shadow_points").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/** Web Push endpoints registered by a user on their devices. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_push_subscriptions_user").on(table.userId)],
);

/**
 * SESSION — Sessão de autenticação via cookie HTTP-only (D-44).
 */
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

/**
 * RPG_CLASS — Classes de personagens (D-21).
 * Campos JSONB: initial_items, proficiencies (schemas definidos em § 7.1)
 */
export const rpgClasses = pgTable("rpg_classes", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  initialItems: jsonb("initial_items").notNull().default([]),
  proficiencies: jsonb("proficiencies").notNull().default({}),
});

/**
 * RPG_RACES — Raças / Ancestralidades de personagens.
 * Campos JSONB: attribute_bonuses, languages, traits, heritages.
 */
export const rpgRaces = pgTable("rpg_races", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: varchar("name", { length: 100 }).notNull(),
  description: text("description"),
  speed: integer("speed").notNull().default(30),
  size: varchar("size", { length: 50 }).notNull().default("Médio"),
  hitPointsBonus: integer("hit_points_bonus").notNull().default(0),
  attributeBonuses: jsonb("attribute_bonuses").notNull().default({}), // { forca?: number, destreza?: number, ... }
  languages: jsonb("languages").notNull().default([]), // string[]
  traits: jsonb("traits").notNull().default([]), // Array<{ name: string; description?: string }>
  heritages: jsonb("heritages").notNull().default([]), // Array<{ name: string; description?: string; hitPointsBonus?: number; attributeBonuses?: Record<string, number> }>
  imageUrl: varchar("image_url", { length: 500 }),
  sourceSystem: varchar("source_system", { length: 50 }).default("custom"), // "dnd5e" | "pf2e" | "custom"
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * CLASS_LEVEL_BENEFIT — Benefícios ganhos por nível da classe (D-21).
 * Campo JSONB: benefits (schema definido em § 7.1)
 */
export const classLevelBenefits = pgTable(
  "class_level_benefits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => rpgClasses.id, { onDelete: "cascade" }),
    level: integer("level").notNull(),
    benefits: jsonb("benefits").notNull().default({}),
  },
  (table) => [index("idx_class_level").on(table.classId, table.level)],
);

/**
 * CHARACTER — Ficha de personagem global (D-06).
 * Campo JSONB: attributes (schema definido em § 7.1)
 */
export const characters = pgTable(
  "characters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    classId: uuid("class_id").references(() => rpgClasses.id, { onDelete: "set null" }),
    raceId: uuid("race_id").references(() => rpgRaces.id, { onDelete: "set null" }),
    pf2e: jsonb("pf2e").$type<import("@/lib/engine/pf2e-character").Pf2eProfile>(),
    activeHeritages: jsonb("active_heritages").$type<string[]>().notNull().default([]),
    name: varchar("name", { length: 100 }).notNull(),
    bannerUrl: varchar("banner_url", { length: 500 }),
    imageUrl: varchar("image_url", { length: 500 }),
    description: text("description"),
    hitPointsMax: integer("hit_points_max").notNull().default(15),
    hitPointsCurrent: integer("hit_points_current").notNull().default(15),
    manaPointsMax: integer("mana_points_max").notNull().default(5),
    manaPointsCurrent: integer("mana_points_current").notNull().default(5),
    attributes: jsonb("attributes").notNull().default({
      forca: 8,
      destreza: 8,
      vigor: 8,
      inteligencia: 8,
      empatia: 8,
      sorte: 8,
    }),
    level: integer("level").notNull().default(1),
    xp: integer("xp").notNull().default(0),
    block: integer("block").notNull().default(0),
    bonusSkillPoints: integer("bonus_skill_points").notNull().default(0),
    deathStatus: varchar("death_status", { length: 20 }).notNull().default("alive"),
    deathSuccesses: integer("death_successes").notNull().default(0),
    deathFailures: integer("death_failures").notNull().default(0),
    // Wallet de moedas (Issue #35)
    coins: jsonb("coins")
      .notNull()
      .default({ bronze: 0, prata: 0, ouro: 0, platina: 0, diamante: 0 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_character_owner").on(table.ownerId)],
);

/**
 * CAMPAIGN — Campanha de RPG (D-02, D-28).
 */
export const campaigns = pgTable("campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  masterId: uuid("master_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  rulesEngine: varchar("rules_engine", { length: 64 }).notNull().default("d20_mod"),
  pvpEnabled: boolean("pvp_enabled").notNull().default(false),
  difficultyModifierShadowPoints: integer("difficulty_modifier_shadow_points").notNull().default(0),
  coverImageUrl: text("cover_image_url"),
  worldMapUrl: text("world_map_url"),
  theme: varchar("theme", { length: 120 }).notNull().default("default-dark"),
  activeAssetId: uuid("active_asset_id").references((): AnyPgColumn => campaignAssets.id, {
    onDelete: "set null",
  }),
  /** Cena ativa do escudo do mestre (issue #86). null = modo Livre. */
  activeScene: varchar("active_scene", { length: 20 }),
  oneShot: boolean("one_shot"),
  maxPlayers: integer("max_players"),
  dice3dPlayersEnabled: boolean("dice3d_players_enabled").notNull().default(true),
  dice3dMasterEnabled: boolean("dice3d_master_enabled").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * CAMPAIGN_ASSETS — Assets visuais compartilhados na campanha (Issue #61).
 * Handouts, mapas, cenas, tokens e ilustrações compartilhados com os jogadores.
 */
export const campaignAssets = pgTable(
  "campaign_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    imageUrl: varchar("image_url", { length: 500 }).notNull(),
    category: varchar("category", { length: 50 }).notNull().default("handout"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_campaign_assets_campaign").on(table.campaignId)],
);

/**
 * CAMPAIGN_AUDIO_TRACKS — Tracks de áudio da jukebox por campanha (Issue #60).
 * Persistência de faixas do YouTube adicionadas pelo mestre.
 */
export const campaignAudioTracks = pgTable(
  "campaign_audio_tracks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    videoId: varchar("video_id", { length: 11 }).notNull(), // ID do YouTube (11 chars)
    title: varchar("title", { length: 200 }).notNull(),
    addedBy: uuid("added_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at").notNull().defaultNow(),
    position: integer("position").notNull().default(0), // ordem de exibição (0, 1, 2...)
    playlistId: varchar("playlist_id", { length: 100 }), // agrupamento em playlist
    playlistName: varchar("playlist_name", { length: 100 }),
    scene: varchar("scene", { length: 20 }), // cena de destino; null = faixa geral (issue #86)
  },
  (table) => [
    uniqueIndex("campaign_audio_tracks_campaign_video_idx").on(table.campaignId, table.videoId),
    index("campaign_audio_tracks_position_idx").on(table.campaignId, table.position),
    index("campaign_audio_tracks_playlist_idx").on(table.campaignId, table.playlistId),
  ],
);

/**
 * WORLD — Mundo dentro de uma campanha (D-06).
 */
export const worlds = pgTable(
  "worlds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    coverUrl: text("cover_url"),
    mapUrl: text("map_url"),
    timeOfDay: varchar("time_of_day", { length: 20 }).notNull().default("morning"),
    dayNumber: integer("day_number").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_world_campaign").on(table.campaignId)],
);

/**
 * MAP_PIN — Marcadores interativos em mapas do mundo (RF-068).
 * Cada pin tem coordenadas geográficas (lat/lng) e dados textuais.
 */
export const mapPins = pgTable(
  "map_pins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    worldId: uuid("world_id")
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_map_pin_world").on(table.worldId)],
);

/**
 * ESTABLISHMENT — Estabelecimentos comerciais/locais de um mundo.
 */
export const establishments = pgTable(
  "establishments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    worldId: uuid("world_id")
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    type: varchar("type", { length: 50 }).notNull().default("general"),
    description: text("description"),
    isOpen: boolean("is_open").notNull().default(false),
    trustLevel: integer("trust_level").notNull().default(0),
    openPeriods: jsonb("open_periods").$type<("morning" | "afternoon" | "night")[] | null>(),
    manualOverride: varchar("manual_override", { length: 20 }).notNull().default("auto"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_establishment_world").on(table.worldId)],
);

export const establishmentInventory = pgTable(
  "establishment_inventory",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    establishmentId: uuid("establishment_id")
      .notNull()
      .references(() => establishments.id, { onDelete: "cascade" }),
    contentType: varchar("content_type", { length: 20 }).notNull().default("items"),
    contentId: uuid("content_id"),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    priceGold: integer("price_gold").notNull().default(0),
    stock: integer("stock").notNull().default(-1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_est_inv_establishment").on(table.establishmentId)],
);

/**
 * NPC — Personagem não-jogador (D-38).
 * worldId NULL => NPC da Biblioteca (global, ficha completa estilo jogador);
 * worldId preenchido => NPC criado dentro de um mundo/campanha.
 * Campo JSONB: attributes (mesmo schema de CHARACTER.attributes)
 */
export const npcs = pgTable(
  "npcs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    worldId: uuid("world_id").references(() => worlds.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    classId: uuid("class_id").references(() => rpgClasses.id, { onDelete: "set null" }),
    name: varchar("name", { length: 100 }).notNull(),
    pf2eStats: jsonb("pf2e_stats").$type<import("@/lib/content/pf2e-monsters").Pf2eMonsterStats>(),
    npcType: varchar("npc_type", { length: 20 }).notNull().default("common"),
    hitPoints: integer("hit_points").notNull().default(10),
    hitPointsMax: integer("hit_points_max").notNull().default(10),
    manaPoints: integer("mana_points").notNull().default(0),
    manaPointsMax: integer("mana_points_max").notNull().default(0),
    attributes: jsonb("attributes").notNull().default({
      forca: 10,
      destreza: 10,
      vigor: 10,
      inteligencia: 10,
      empatia: 10,
      sorte: 10,
    }),
    level: integer("level").notNull().default(1),
    xp: integer("xp").notNull().default(0),
    block: integer("block").notNull().default(0),
    imageUrl: varchar("image_url", { length: 500 }),
    xpReward: integer("xp_reward").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_npc_world").on(table.worldId)],
);

/**
 * NPC_PIN — Atalhos rápidos na ficha simplificada do NPC (RF-065, D-38).
 * pinType: "skill" | "spell" | "attack". contentId aponta para skills/spells.
 */
export const npcPins = pgTable(
  "npc_pins",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    npcId: uuid("npc_id")
      .notNull()
      .references(() => npcs.id, { onDelete: "cascade" }),
    pinType: varchar("pin_type", { length: 20 }).notNull(),
    contentId: uuid("content_id"),
    label: varchar("label", { length: 100 }).notNull(),
    rollExpression: varchar("roll_expression", { length: 200 }),
    // Dano configurado (issue #90): ataque e dano separados; roll_expression
    // permanece como campo legado para compatibilidade.
    attackExpression: varchar("attack_expression", { length: 200 }),
    damageExpression: varchar("damage_expression", { length: 200 }),
    damageType: varchar("damage_type", { length: 30 }),
    criticalRange: integer("critical_range"),
    manaCost: integer("mana_cost"),
    circle: integer("circle"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_npc_pin_npc").on(table.npcId)],
);

/**
 * NPC_CAMPAIGN — Inclusão de NPCs da Biblioteca em campanhas (N:N).
 */
export const npcCampaigns = pgTable(
  "npc_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    npcId: uuid("npc_id")
      .notNull()
      .references(() => npcs.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_npc_campaign_unique").on(table.npcId, table.campaignId),
    index("idx_npc_campaign_campaign").on(table.campaignId),
  ],
);

/**
 * CAMPAIGN_LOG — Log da sessão no Escudo do Mestre (RF-050, RF-041, RF-049).
 * Registra rolagens, dano, XP e alterações feitas por jogadores/mestre.
 */
export const campaignLogs = pgTable(
  "campaign_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    actorType: varchar("actor_type", { length: 20 }).notNull().default("system"),
    actorId: uuid("actor_id"),
    actorName: varchar("actor_name", { length: 100 }),
    action: varchar("action", { length: 40 }).notNull(),
    description: text("description"),
    payload: jsonb("payload").notNull().default({}),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_campaign_log_campaign").on(table.campaignId, table.createdAt)],
);

// =============================================================================
// ENCONTROS — Combates vinculados a mundos
// =============================================================================

/**
 * ENCOUNTER — Encontro/combate configurado para um mundo.
 */
export const encounters = pgTable(
  "encounters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    worldId: uuid("world_id")
      .notNull()
      .references(() => worlds.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 200 }).notNull(),
    description: text("description"),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_encounter_world").on(table.worldId)],
);

/**
 * ENCOUNTER_PARTICIPANT — Participantes selecionados para o encontro.
 */
export const encounterParticipants = pgTable(
  "encounter_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    encounterId: uuid("encounter_id")
      .notNull()
      .references(() => encounters.id, { onDelete: "cascade" }),
    actorType: varchar("actor_type", { length: 20 }).notNull(), // "character" | "npc"
    actorId: uuid("actor_id").notNull(),
    initiative: integer("initiative"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_encounter_participant_encounter").on(table.encounterId),
    uniqueIndex("idx_encounter_participant_unique").on(
      table.encounterId,
      table.actorType,
      table.actorId,
    ),
  ],
);

// =============================================================================
// VÍNCULO N:N — Personagem ↔ Campanha (D-06, D-07)
// =============================================================================

/**
 * CHARACTER_CAMPAIGN — Vínculo N:N com status de aprovação.
 * Campo JSONB: shadow_points_bonuses (schema definido em § 7.1)
 */
export const characterCampaigns = pgTable(
  "character_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    approvalStatus: varchar("approval_status", { length: 20 }).notNull().default("draft"),
    origin: varchar("origin", { length: 30 }).notNull().default("player_created"),
    sessionsPlayed: integer("sessions_played").notNull().default(0),
    shadowPointsBonuses: jsonb("shadow_points_bonuses").notNull().default([]),
  },
  (table) => [
    uniqueIndex("idx_char_campaign_unique").on(table.characterId, table.campaignId),
    index("idx_char_campaign_campaign").on(table.campaignId),
  ],
);

// =============================================================================
// BIBLIOTECA — Global vs Por Campanha (D-08)
// campaign_id NULL => ESCOPO GLOBAL
// campaign_id NOT NULL => ESCOPO POR CAMPANHA
// =============================================================================

/**
 * LIBRARY_DOCUMENT — Documento de regras/suplementos (Issue #6).
 * Referenciado por URL externa ou repositório configurado sem upload binário.
 */
export const libraryDocuments = pgTable(
  "library_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    coverUrl: varchar("cover_url", { length: 1000 }),
    externalUrl: varchar("external_url", { length: 1000 }).notNull(),
    provider: varchar("provider", { length: 50 }).notNull().default("external"),
    category: varchar("category", { length: 50 }).notNull().default("livro-base"),
    tags: text("tags").array(),
    isOfficial: boolean("is_official").notNull().default(false),
    isPublic: boolean("is_public").notNull().default(true),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    systemId: varchar("system_id", { length: 64 }),
    pluginDocKey: varchar("plugin_doc_key", { length: 100 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_library_doc_campaign").on(table.campaignId),
    index("idx_library_doc_category").on(table.category),
    index("idx_library_doc_system").on(table.systemId),
  ],
);

/**
 * ATTACK — Ataque da Biblioteca Global (issue #90 follow-up).
 * Ataques configurados ficam junto dos dados da biblioteca e podem ser
 * vinculados a NPCs via npc_pins.content_id.
 */
export const attacks = pgTable(
  "attacks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    attackExpression: varchar("attack_expression", { length: 200 }),
    damageExpression: varchar("damage_expression", { length: 200 }),
    damageType: varchar("damage_type", { length: 30 }),
    criticalRange: integer("critical_range"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_attack_campaign").on(table.campaignId)],
);

/**
 * SKILL — Perícia (D-20, D-35, D-40).
 */
export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    rollExpression: varchar("roll_expression", { length: 200 }),
    keyAttribute: varchar("key_attribute", { length: 20 }).notNull(),
    ruleSystem: varchar("rule_system", { length: 20 }).notNull().default("generic"),
  },
  (table) => [index("idx_skill_campaign").on(table.campaignId)],
);

/**
 * SPELL — Magia (D-22, D-39).
 */
export const spells = pgTable(
  "spells",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    circle: integer("circle").notNull().default(1),
    manaCost: integer("mana_cost").notNull().default(0),
    description: text("description"),
    useType: varchar("use_type", { length: 250 }).notNull().default("somatic"),
    duration: varchar("duration", { length: 100 }),
    extraEffect: text("extra_effect"),
    actionCostOverride: integer("action_cost_override"),
    imageUrl: varchar("image_url", { length: 500 }),
    range: varchar("range", { length: 250 }),
    target: text("target"),
    area: varchar("area", { length: 250 }),
    damage: jsonb("damage"),
    damageType: varchar("damage_type", { length: 100 }),
    structuredEffects: jsonb("structured_effects"),
    castingTime: varchar("casting_time", { length: 100 }),
    translation: jsonb("translation"),
    ruleSystem: varchar("rule_system", { length: 20 }).notNull().default("generic"),
  },
  (table) => [index("idx_spell_campaign").on(table.campaignId)],
);

/**
 * ITEM — Item de equipamento (D-08, D-27).
 */
export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    qualityDescription: text("quality_description"),
    counterpointDescription: text("counterpoint_description"),
    sourceKey: varchar("source_key", { length: 500 }).unique(),
    imageUrl: varchar("image_url", { length: 500 }),
    sourceData: jsonb("source_data"),
    translation: jsonb("translation"),
    ruleSystem: varchar("rule_system", { length: 20 }).notNull().default("generic"),
  },
  (table) => [
    index("idx_item_campaign").on(table.campaignId),
    index("idx_item_category").on(table.sourceKey),
  ],
);

/**
 * CONDITION — Condição aplicável (ferido, caído, etc.) (D-08).
 */
export const conditions = pgTable(
  "conditions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    description: text("description"),
    ruleSystem: varchar("rule_system", { length: 20 }).notNull().default("generic"),
  },
  (table) => [index("idx_condition_campaign").on(table.campaignId)],
);

// =============================================================================
// JUNÇÕES — Ficha x Conteúdo
// =============================================================================

/**
 * CHARACTER_SKILL — Perícias do personagem (D-20).
 */
export const characterSkills = pgTable(
  "character_skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    skillId: uuid("skill_id")
      .notNull()
      .references(() => skills.id, { onDelete: "cascade" }),
    trained: boolean("trained").notNull().default(false),
  },
  (table) => [uniqueIndex("idx_char_skill_unique").on(table.characterId, table.skillId)],
);

/**
 * CHARACTER_SPELL — Magias do personagem.
 */
export const characterSpells = pgTable(
  "character_spells",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    spellId: uuid("spell_id")
      .notNull()
      .references(() => spells.id, { onDelete: "cascade" }),
  },
  (table) => [uniqueIndex("idx_char_spell_unique").on(table.characterId, table.spellId)],
);

/**
 * CHARACTER_ITEM — Itens do personagem.
 */
export const characterItems = pgTable(
  "character_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    hitRoll: varchar("hit_roll", { length: 200 }),
    damageRoll: varchar("damage_roll", { length: 200 }),
  },
  (table) => [uniqueIndex("idx_char_item_unique").on(table.characterId, table.itemId)],
);

/**
 * CHARACTER_CONDITION — Condições ativas no personagem.
 */
export const characterConditions = pgTable(
  "character_conditions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    conditionId: uuid("condition_id")
      .notNull()
      .references(() => conditions.id, { onDelete: "cascade" }),
    permanent: boolean("permanent").notNull().default(false),
    appliedAt: timestamp("applied_at").notNull().defaultNow(),
  },
  (table) => [index("idx_char_condition").on(table.characterId)],
);

// =============================================================================
// COMPARTILHAMENTO / NFC (D-05, D-04)
// =============================================================================

/**
 * PUBLIC_SHARE_LINK — Link público permanente da ficha (RNF-003).
 */
export const publicShareLinks = pgTable(
  "public_share_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    token: varchar("token", { length: 255 }).notNull().unique(),
    kind: varchar("kind", { length: 10 }).notNull().default("view"), // view | acquire
    revoked: boolean("revoked").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("idx_public_link_character").on(table.characterId)],
);

/**
 * CAMPAIGN_INVITE — Convite para jogador entrar na campanha (RF-015).
 */
export const campaignInvites = pgTable(
  "campaign_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    token: varchar("token", { length: 255 }).notNull().unique(),
    revoked: boolean("revoked").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_campaign_invite_campaign").on(table.campaignId),
    index("idx_campaign_invite_user").on(table.userId),
  ],
);

/**
 * NFC_TAG — Etiqueta NFC associada a um personagem (D-04, D-36).
 */
export const nfcTags = pgTable("nfc_tags", {
  id: uuid("id").primaryKey().defaultRandom(),
  characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
  ndefUrl: varchar("ndef_url", { length: 500 }).notNull().unique(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// =============================================================================
// DUELO — P2P entre jogadores (D-45)
// =============================================================================

/**
 * DUEL — Instância de duelo entre jogadores.
 */
export const duels = pgTable(
  "duels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    status: varchar("status", { length: 20 }).notNull().default("pending"),
    permanentResults: boolean("permanent_results").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
  },
  (table) => [index("idx_duel_campaign").on(table.campaignId)],
);

/**
 * DUEL_PARTICIPANT — Participante de um duelo.
 */
export const duelParticipants = pgTable(
  "duel_participants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    duelId: uuid("duel_id")
      .notNull()
      .references(() => duels.id, { onDelete: "cascade" }),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    inviteStatus: varchar("invite_status", { length: 20 }).notNull().default("pending"),
    turnOrder: integer("turn_order"),
    actionsRemaining: integer("actions_remaining").notNull().default(3),
  },
  (table) => [
    uniqueIndex("idx_duel_participant_unique").on(table.duelId, table.characterId),
    index("idx_duel_participant_duel").on(table.duelId),
  ],
);

// =============================================================================
// MISSING — Edição ZERO (Horror Analógico e Investigação Minimalista)
// =============================================================================

/**
 * MISSING_CAMPAIGN_STATES — Estado agregado da campanha de MISSING.
 */
export const missingCampaignStates = pgTable(
  "missing_campaign_states",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" })
      .unique(),
    activeScene: jsonb("active_scene")
      .notNull()
      .default({ title: "Cena Inicial", isActive: true, threats: [] }),
    cluesBank: jsonb("clues_bank").notNull().default([]),
    investigationWeb: jsonb("investigation_web").notNull().default({ connections: [] }),
    epiphanyHistory: jsonb("epiphany_history").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_missing_campaign_states_campaign").on(table.campaignId)],
);

/**
 * MISSING_HABITANTS — Ficha / Registro de Habitante de MISSING.
 */
export const missingHabitants = pgTable(
  "missing_habitants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("active"),
    lines: jsonb("lines").notNull().default([]),
    equipments: jsonb("equipments").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_missing_habitants_campaign").on(table.campaignId),
    index("idx_missing_habitants_owner").on(table.ownerId),
  ],
);

/**
 * MISSING_ACTION_LEDGER — Livro-razão de eventos e ações de MISSING.
 */
export const missingActionLedger = pgTable(
  "missing_action_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    habitantId: uuid("habitant_id").references(() => missingHabitants.id, { onDelete: "set null" }),
    actorRole: varchar("actor_role", { length: 20 }).notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("event_type", { length: 50 }).notNull(),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_missing_ledger_campaign").on(table.campaignId, table.createdAt),
    index("idx_missing_ledger_habitant").on(table.habitantId),
  ],
);

// =============================================================================
// FALLOUT 2d20 — Modiphius Entertainment (Sistema Pós-Apocalíptico)
// =============================================================================

/**
 * FALLOUT_CAMPAIGN_STATES — Estado compartilhado da campanha (AP da Equipe e do Supervisor).
 */
export const falloutCampaignStates = pgTable(
  "fallout_campaign_states",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" })
      .unique(),
    partyAP: integer("party_ap").notNull().default(0),
    maxPartyAP: integer("max_party_ap").notNull().default(6),
    overseerAP: integer("overseer_ap").notNull().default(0),
    scarcityLevel: varchar("scarcity_level", { length: 20 }).notNull().default("standard"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_fallout_campaign_states_campaign").on(table.campaignId)],
);

/**
 * FALLOUT_CHARACTERS — Ficha completa do personagem em Fallout 2d20.
 */
export const falloutCharacters = pgTable(
  "fallout_characters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 100 }).notNull(),
    origin: varchar("origin", { length: 50 }).notNull().default("vault_dweller"),
    level: integer("level").notNull().default(1),
    xp: integer("xp").notNull().default(0),
    caps: integer("caps").notNull().default(0),
    hpCurrent: integer("hp_current").notNull().default(10),
    hpMax: integer("hp_max").notNull().default(10),
    radiation: integer("radiation").notNull().default(0),
    luckPointsCurrent: integer("luck_points_current").notNull().default(5),
    defense: integer("defense").notNull().default(1),
    initiative: integer("initiative").notNull().default(10),
    meleeDamageBonus: integer("melee_damage_bonus").notNull().default(0),
    carryWeightMax: integer("carry_weight_max").notNull().default(200),
    carryWeightCurrent: real("carry_weight_current").notNull().default(0),
    encumbranceLevel: integer("encumbrance_level").notNull().default(0),
    attributes: jsonb("attributes").notNull().default({}),
    skills: jsonb("skills").notNull().default({}),
    tagSkills: jsonb("tag_skills").notNull().default([]),
    bodyParts: jsonb("body_parts").notNull().default({}),
    items: jsonb("items").notNull().default([]),
    perks: jsonb("perks").notNull().default([]),
    conditions: jsonb("conditions").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_fallout_characters_campaign").on(table.campaignId),
    index("idx_fallout_characters_owner").on(table.ownerId),
  ],
);

// =============================================================================
// RELATIONS — Drizzle relational queries
// =============================================================================

export const usersRelations = relations(users, ({ many }) => ({
  characters: many(characters),
  campaigns: many(campaigns),
  sessions: many(sessions),
  campaignInvites: many(campaignInvites),
  missingHabitants: many(missingHabitants),
  missingActionLedger: many(missingActionLedger),
  falloutCharacters: many(falloutCharacters),
  communityPosts: many(communityPosts),
  communityLikes: many(communityLikes),
  communityComments: many(communityComments),
  communityClones: many(communityClones),
  installedPlugins: many(installedPlugins),
  pluginDocumentBindings: many(pluginDocumentBindings),
  characterRegistry: many(characterRegistry),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const rpgClassesRelations = relations(rpgClasses, ({ many }) => ({
  levelBenefits: many(classLevelBenefits),
  characters: many(characters),
}));

export const rpgRacesRelations = relations(rpgRaces, () => ({}));

export const classLevelBenefitsRelations = relations(classLevelBenefits, ({ one }) => ({
  rpgClass: one(rpgClasses, { fields: [classLevelBenefits.classId], references: [rpgClasses.id] }),
}));

export const charactersRelations = relations(characters, ({ one, many }) => ({
  owner: one(users, { fields: [characters.ownerId], references: [users.id] }),
  rpgClass: one(rpgClasses, { fields: [characters.classId], references: [rpgClasses.id] }),
  rpgRace: one(rpgRaces, { fields: [characters.raceId], references: [rpgRaces.id] }),
  characterCampaigns: many(characterCampaigns),
  characterSkills: many(characterSkills),
  characterSpells: many(characterSpells),
  characterItems: many(characterItems),
  characterConditions: many(characterConditions),
  publicShareLinks: many(publicShareLinks),
  nfcTag: many(nfcTags),
  duelParticipations: many(duelParticipants),
}));

export const campaignsRelations = relations(campaigns, ({ one, many }) => ({
  master: one(users, { fields: [campaigns.masterId], references: [users.id] }),
  worlds: many(worlds),
  characterCampaigns: many(characterCampaigns),
  campaignInvites: many(campaignInvites),
  skills: many(skills),
  spells: many(spells),
  items: many(items),
  conditions: many(conditions),
  duels: many(duels),
  npcCampaigns: many(npcCampaigns),
  logs: many(campaignLogs),
  libraryDocuments: many(libraryDocuments),
  missingCampaignState: one(missingCampaignStates),
  missingHabitants: many(missingHabitants),
  missingActionLedger: many(missingActionLedger),
  falloutCampaignState: one(falloutCampaignStates),
  falloutCharacters: many(falloutCharacters),
  audioTracks: many(campaignAudioTracks),
  assets: many(campaignAssets),
  activeAsset: one(campaignAssets, {
    fields: [campaigns.activeAssetId],
    references: [campaignAssets.id],
  }),
  pluginDocumentBindings: many(pluginDocumentBindings),
}));

export const campaignAssetsRelations = relations(campaignAssets, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [campaignAssets.campaignId],
    references: [campaigns.id],
  }),
}));

export const campaignAudioTracksRelations = relations(campaignAudioTracks, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [campaignAudioTracks.campaignId],
    references: [campaigns.id],
  }),
  addedByUser: one(users, {
    fields: [campaignAudioTracks.addedBy],
    references: [users.id],
  }),
}));

export const worldsRelations = relations(worlds, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [worlds.campaignId], references: [campaigns.id] }),
  npcs: many(npcs),
  encounters: many(encounters),
  establishments: many(establishments),
  mapPins: many(mapPins),
}));

export const establishmentsRelations = relations(establishments, ({ one }) => ({
  world: one(worlds, { fields: [establishments.worldId], references: [worlds.id] }),
}));

export const establishmentInventoryRelations = relations(establishmentInventory, ({ one }) => ({
  establishment: one(establishments, {
    fields: [establishmentInventory.establishmentId],
    references: [establishments.id],
  }),
}));

export const npcsRelations = relations(npcs, ({ one, many }) => ({
  world: one(worlds, { fields: [npcs.worldId], references: [worlds.id] }),
  owner: one(users, { fields: [npcs.ownerId], references: [users.id] }),
  rpgClass: one(rpgClasses, { fields: [npcs.classId], references: [rpgClasses.id] }),
  pins: many(npcPins),
  npcCampaigns: many(npcCampaigns),
}));

export const npcPinsRelations = relations(npcPins, ({ one }) => ({
  npc: one(npcs, { fields: [npcPins.npcId], references: [npcs.id] }),
}));

export const npcCampaignsRelations = relations(npcCampaigns, ({ one }) => ({
  npc: one(npcs, { fields: [npcCampaigns.npcId], references: [npcs.id] }),
  campaign: one(campaigns, {
    fields: [npcCampaigns.campaignId],
    references: [campaigns.id],
  }),
}));

export const campaignLogsRelations = relations(campaignLogs, ({ one }) => ({
  campaign: one(campaigns, { fields: [campaignLogs.campaignId], references: [campaigns.id] }),
  creator: one(users, { fields: [campaignLogs.createdById], references: [users.id] }),
}));

export const encountersRelations = relations(encounters, ({ one, many }) => ({
  world: one(worlds, { fields: [encounters.worldId], references: [worlds.id] }),
  participants: many(encounterParticipants),
}));

export const encounterParticipantsRelations = relations(encounterParticipants, ({ one }) => ({
  encounter: one(encounters, {
    fields: [encounterParticipants.encounterId],
    references: [encounters.id],
  }),
}));

export const characterCampaignsRelations = relations(characterCampaigns, ({ one }) => ({
  character: one(characters, {
    fields: [characterCampaigns.characterId],
    references: [characters.id],
  }),
  campaign: one(campaigns, {
    fields: [characterCampaigns.campaignId],
    references: [campaigns.id],
  }),
}));

export const skillsRelations = relations(skills, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [skills.campaignId], references: [campaigns.id] }),
  characterSkills: many(characterSkills),
}));

export const spellsRelations = relations(spells, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [spells.campaignId], references: [campaigns.id] }),
  characterSpells: many(characterSpells),
}));

export const itemsRelations = relations(items, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [items.campaignId], references: [campaigns.id] }),
  characterItems: many(characterItems),
}));

export const conditionsRelations = relations(conditions, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [conditions.campaignId], references: [campaigns.id] }),
  characterConditions: many(characterConditions),
}));

export const characterSkillsRelations = relations(characterSkills, ({ one }) => ({
  character: one(characters, {
    fields: [characterSkills.characterId],
    references: [characters.id],
  }),
  skill: one(skills, { fields: [characterSkills.skillId], references: [skills.id] }),
}));

export const characterSpellsRelations = relations(characterSpells, ({ one }) => ({
  character: one(characters, {
    fields: [characterSpells.characterId],
    references: [characters.id],
  }),
  spell: one(spells, { fields: [characterSpells.spellId], references: [spells.id] }),
}));

export const characterItemsRelations = relations(characterItems, ({ one }) => ({
  character: one(characters, {
    fields: [characterItems.characterId],
    references: [characters.id],
  }),
  item: one(items, { fields: [characterItems.itemId], references: [items.id] }),
}));

export const characterConditionsRelations = relations(characterConditions, ({ one }) => ({
  character: one(characters, {
    fields: [characterConditions.characterId],
    references: [characters.id],
  }),
  condition: one(conditions, {
    fields: [characterConditions.conditionId],
    references: [conditions.id],
  }),
}));

export const publicShareLinksRelations = relations(publicShareLinks, ({ one }) => ({
  character: one(characters, {
    fields: [publicShareLinks.characterId],
    references: [characters.id],
  }),
}));

export const campaignInvitesRelations = relations(campaignInvites, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [campaignInvites.campaignId],
    references: [campaigns.id],
  }),
  user: one(users, {
    fields: [campaignInvites.userId],
    references: [users.id],
  }),
}));

export const nfcTagsRelations = relations(nfcTags, ({ one }) => ({
  character: one(characters, { fields: [nfcTags.characterId], references: [characters.id] }),
}));

export const mapPinsRelations = relations(mapPins, ({ one }) => ({
  world: one(worlds, { fields: [mapPins.worldId], references: [worlds.id] }),
}));

export const duelsRelations = relations(duels, ({ one, many }) => ({
  campaign: one(campaigns, { fields: [duels.campaignId], references: [campaigns.id] }),
  participants: many(duelParticipants),
}));

export const duelParticipantsRelations = relations(duelParticipants, ({ one }) => ({
  duel: one(duels, { fields: [duelParticipants.duelId], references: [duels.id] }),
  character: one(characters, {
    fields: [duelParticipants.characterId],
    references: [characters.id],
  }),
}));

export const libraryDocumentsRelations = relations(libraryDocuments, ({ one, many }) => ({
  campaign: one(campaigns, {
    fields: [libraryDocuments.campaignId],
    references: [campaigns.id],
  }),
  pluginBindings: many(pluginDocumentBindings),
}));

/**
 * OAUTH_ACCOUNT — Vinculação de contas de provedores externos (Discord, etc.).
 * Multi-provider, mantém users e sessions desacoplados.
 */
export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 50 }).notNull(),
    providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_oauth_provider_account").on(table.provider, table.providerAccountId),
    index("idx_oauth_accounts_user").on(table.userId),
  ],
);

export const oauthAccountsRelations = relations(oauthAccounts, ({ one }) => ({
  user: one(users, {
    fields: [oauthAccounts.userId],
    references: [users.id],
  }),
}));

export const missingCampaignStatesRelations = relations(missingCampaignStates, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [missingCampaignStates.campaignId],
    references: [campaigns.id],
  }),
}));

export const missingHabitantsRelations = relations(missingHabitants, ({ one, many }) => ({
  campaign: one(campaigns, {
    fields: [missingHabitants.campaignId],
    references: [campaigns.id],
  }),
  owner: one(users, {
    fields: [missingHabitants.ownerId],
    references: [users.id],
  }),
  actionLedger: many(missingActionLedger),
}));

export const missingActionLedgerRelations = relations(missingActionLedger, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [missingActionLedger.campaignId],
    references: [campaigns.id],
  }),
  habitant: one(missingHabitants, {
    fields: [missingActionLedger.habitantId],
    references: [missingHabitants.id],
  }),
  actor: one(users, {
    fields: [missingActionLedger.actorId],
    references: [users.id],
  }),
}));

export const falloutCampaignStatesRelations = relations(falloutCampaignStates, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [falloutCampaignStates.campaignId],
    references: [campaigns.id],
  }),
}));

export const falloutCharactersRelations = relations(falloutCharacters, ({ one }) => ({
  campaign: one(campaigns, {
    fields: [falloutCharacters.campaignId],
    references: [campaigns.id],
  }),
  owner: one(users, {
    fields: [falloutCharacters.ownerId],
    references: [users.id],
  }),
}));

// =============================================================================
// COMUNIDADE (ISSUE #46 — Modelo Híbrido Relacional + Snapshot JSON)
// =============================================================================

/**
 * COMMUNITY_POSTS — Posts compartilhados na comunidade.
 * Armazena snapshots JSON congelados do conteúdo compartilhado (spell, item, class, npc, world, campaign).
 */
export const communityPosts = pgTable("community_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 150 }).notNull(),
  description: text("description"),
  contentType: varchar("content_type", { length: 30 }).notNull(), // "spell" | "item" | "class" | "npc" | "world" | "campaign"
  contentId: uuid("content_id"), // ID opcional de referência original
  tags: jsonb("tags").notNull().default([]), // string[]
  payload: jsonb("payload").notNull(), // Snapshot JSON congelado da entidade
  clonesCount: integer("clones_count").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * COMMUNITY_LIKES — Curtidas em posts da comunidade.
 * Chave primária composta: postId + userId (um usuário curte um post no máximo uma vez).
 */
export const communityLikes = pgTable(
  "community_likes",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => communityPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.postId, table.userId] }),
  }),
);

/**
 * COMMUNITY_COMMENTS — Comentários em posts da comunidade.
 */
export const communityComments = pgTable("community_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id")
    .notNull()
    .references(() => communityPosts.id, { onDelete: "cascade" }),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  commentType: varchar("comment_type", { length: 20 }).notNull().default("text"),
  attachmentContentType: varchar("attachment_content_type", { length: 50 }),
  attachmentTitle: varchar("attachment_title", { length: 255 }),
  attachmentPayload: jsonb("attachment_payload"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

/**
 * COMMUNITY_CLONES — Rastreamento de clonagens de posts da comunidade.
 */
export const communityClones = pgTable("community_clones", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id")
    .notNull()
    .references(() => communityPosts.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  clonedAt: timestamp("cloned_at").notNull().defaultNow(),
});

/**
 * COMMUNITY_POST_VOTES — Votos em posts da comunidade (Reddit style: 1 ou -1).
 * Chave primária composta: postId + userId.
 */
export const communityPostVotes = pgTable(
  "community_post_votes",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => communityPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    value: integer("value").notNull(), // 1 para upvote, -1 para downvote
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.postId, table.userId] }),
  }),
);

// Relations da Comunidade
export const communityPostsRelations = relations(communityPosts, ({ one, many }) => ({
  author: one(users, {
    fields: [communityPosts.authorId],
    references: [users.id],
  }),
  likes: many(communityLikes),
  votes: many(communityPostVotes),
  comments: many(communityComments),
  clones: many(communityClones),
}));

export const communityLikesRelations = relations(communityLikes, ({ one }) => ({
  post: one(communityPosts, {
    fields: [communityLikes.postId],
    references: [communityPosts.id],
  }),
  user: one(users, {
    fields: [communityLikes.userId],
    references: [users.id],
  }),
}));

export const communityPostVotesRelations = relations(communityPostVotes, ({ one }) => ({
  post: one(communityPosts, {
    fields: [communityPostVotes.postId],
    references: [communityPosts.id],
  }),
  user: one(users, {
    fields: [communityPostVotes.userId],
    references: [users.id],
  }),
}));

export const communityCommentsRelations = relations(communityComments, ({ one }) => ({
  post: one(communityPosts, {
    fields: [communityComments.postId],
    references: [communityPosts.id],
  }),
  author: one(users, {
    fields: [communityComments.authorId],
    references: [users.id],
  }),
}));

export const communityClonesRelations = relations(communityClones, ({ one }) => ({
  post: one(communityPosts, {
    fields: [communityClones.postId],
    references: [communityPosts.id],
  }),
  user: one(users, {
    fields: [communityClones.userId],
    references: [users.id],
  }),
}));

// =============================================================================
// GRUPOS DE CHAT E ENQUETES DA CAMPANHA (Issue #62)
// =============================================================================

/**
 * CAMPAIGN_CHAT_GROUPS — Grupo de chat vinculado 1:1 à campanha.
 */
export const campaignChatGroups = pgTable(
  "campaign_chat_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    type: varchar("type", { length: 20 }).notNull().default("campaign"), // "campaign" | "dm"
    name: varchar("name", { length: 200 }).notNull(),
    avatarUrl: varchar("avatar_url", { length: 500 }),
    userAId: uuid("user_a_id").references(() => users.id, { onDelete: "cascade" }),
    userBId: uuid("user_b_id").references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_campaign_chat_groups_campaign").on(table.campaignId),
    uniqueIndex("idx_dm_pair").on(table.userAId, table.userBId),
  ],
);

/**
 * CAMPAIGN_CHAT_MEMBERS — Membros e papéis no grupo de chat da campanha.
 */
export const campaignChatMembers = pgTable(
  "campaign_chat_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => campaignChatGroups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: varchar("role", { length: 20 }).notNull().default("member"), // "admin" | "member"
    canRead: boolean("can_read").notNull().default(true),
    canWrite: boolean("can_write").notNull().default(true),
    canShare: boolean("can_share").notNull().default(true),
    lastReadAt: timestamp("last_read_at").notNull().defaultNow(),
    joinedAt: timestamp("joined_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_chat_members_group_user").on(table.groupId, table.userId),
    index("idx_chat_members_user").on(table.userId),
    index("idx_chat_members_group").on(table.groupId),
  ],
);

/**
 * CAMPAIGN_CHAT_MESSAGES — Mensagens trocadas no grupo de chat.
 */
export const campaignChatMessages = pgTable(
  "campaign_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => campaignChatGroups.id, { onDelete: "cascade" }),
    senderId: uuid("sender_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    type: varchar("type", { length: 20 }).notNull().default("text"), // "text" | "poll" | "system"
    payload: jsonb("payload"), // SharePayload quando type = "share"
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_chat_messages_group_created").on(table.groupId, table.createdAt),
    index("idx_chat_messages_sender").on(table.senderId),
  ],
);

/**
 * CAMPAIGN_CHAT_POLLS — Enquetes vinculadas a uma mensagem do grupo (criadas pelo mestre).
 */
export const campaignChatPolls = pgTable(
  "campaign_chat_polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => campaignChatMessages.id, { onDelete: "cascade" }),
    groupId: uuid("group_id")
      .notNull()
      .references(() => campaignChatGroups.id, { onDelete: "cascade" }),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    isMultipleChoice: boolean("is_multiple_choice").notNull().default(false),
    status: varchar("status", { length: 20 }).notNull().default("open"), // "open" | "closed"
    closedAt: timestamp("closed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_chat_polls_message").on(table.messageId),
    index("idx_chat_polls_group").on(table.groupId),
  ],
);

/**
 * CAMPAIGN_CHAT_POLL_OPTIONS — Opções da enquete.
 */
export const campaignChatPollOptions = pgTable(
  "campaign_chat_poll_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => campaignChatPolls.id, { onDelete: "cascade" }),
    text: varchar("text", { length: 255 }).notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [index("idx_poll_options_poll_pos").on(table.pollId, table.position)],
);

/**
 * CAMPAIGN_CHAT_POLL_VOTES — Votos registrados nas opções de uma enquete.
 */
export const campaignChatPollVotes = pgTable(
  "campaign_chat_poll_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => campaignChatPolls.id, { onDelete: "cascade" }),
    optionId: uuid("option_id")
      .notNull()
      .references(() => campaignChatPollOptions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    votedAt: timestamp("voted_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_poll_votes_unique").on(table.pollId, table.userId, table.optionId),
    index("idx_poll_votes_option").on(table.optionId),
    index("idx_poll_votes_user").on(table.userId),
  ],
);

// Relações do Chat
export const campaignChatGroupsRelations = relations(campaignChatGroups, ({ one, many }) => ({
  campaign: one(campaigns, {
    fields: [campaignChatGroups.campaignId],
    references: [campaigns.id],
  }),
  members: many(campaignChatMembers),
  messages: many(campaignChatMessages),
  polls: many(campaignChatPolls),
}));

export const campaignChatMembersRelations = relations(campaignChatMembers, ({ one }) => ({
  group: one(campaignChatGroups, {
    fields: [campaignChatMembers.groupId],
    references: [campaignChatGroups.id],
  }),
  user: one(users, {
    fields: [campaignChatMembers.userId],
    references: [users.id],
  }),
}));

export const campaignChatMessagesRelations = relations(campaignChatMessages, ({ one }) => ({
  group: one(campaignChatGroups, {
    fields: [campaignChatMessages.groupId],
    references: [campaignChatGroups.id],
  }),
  sender: one(users, {
    fields: [campaignChatMessages.senderId],
    references: [users.id],
  }),
  poll: one(campaignChatPolls, {
    fields: [campaignChatMessages.id],
    references: [campaignChatPolls.messageId],
  }),
}));

export const campaignChatPollsRelations = relations(campaignChatPolls, ({ one, many }) => ({
  message: one(campaignChatMessages, {
    fields: [campaignChatPolls.messageId],
    references: [campaignChatMessages.id],
  }),
  group: one(campaignChatGroups, {
    fields: [campaignChatPolls.groupId],
    references: [campaignChatGroups.id],
  }),
  createdBy: one(users, {
    fields: [campaignChatPolls.createdById],
    references: [users.id],
  }),
  options: many(campaignChatPollOptions),
  votes: many(campaignChatPollVotes),
}));

export const campaignChatPollOptionsRelations = relations(
  campaignChatPollOptions,
  ({ one, many }) => ({
    poll: one(campaignChatPolls, {
      fields: [campaignChatPollOptions.pollId],
      references: [campaignChatPolls.id],
    }),
    votes: many(campaignChatPollVotes),
  }),
);

export const campaignChatPollVotesRelations = relations(campaignChatPollVotes, ({ one }) => ({
  poll: one(campaignChatPolls, {
    fields: [campaignChatPollVotes.pollId],
    references: [campaignChatPolls.id],
  }),
  option: one(campaignChatPollOptions, {
    fields: [campaignChatPollVotes.optionId],
    references: [campaignChatPollOptions.id],
  }),
  user: one(users, {
    fields: [campaignChatPollVotes.userId],
    references: [users.id],
  }),
}));

// =============================================================================
// SESSÕES AGENDADAS E CANDIDATURAS (Issue #63)
// =============================================================================

/**
 * CAMPAIGN_SESSIONS — Sessão agendada pelo mestre (Issue #63).
 * proposedStart/proposedEnd delimitam o período proposto (inclusivo);
 * scheduledAt é a data/hora final batida pelo mestre.
 */
export const campaignSessions = pgTable(
  "campaign_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    masterId: uuid("master_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    proposedStart: timestamp("proposed_start", { withTimezone: true }).notNull(),
    proposedEnd: timestamp("proposed_end", { withTimezone: true }).notNull(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    reminderClaimedAt: timestamp("reminder_claimed_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull().default(240),
    xpReward: integer("xp_reward"),
    sessionType: varchar("session_type", { length: 20 }).notNull(), // "one_shot" | "continuing"
    maxSlots: integer("max_slots").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("proposed"), // proposed | confirmed | cancelled
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_sessions_campaign_status").on(table.campaignId, table.status),
    index("idx_sessions_feed").on(table.status, table.proposedStart),
    index("idx_sessions_master").on(table.masterId),
  ],
);

/**
 * SESSION_CANDIDATES — Candidatura de jogador a uma sessão com disponibilidade.
 */
export const sessionCandidates = pgTable(
  "session_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => campaignSessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    characterId: uuid("character_id").references(() => characters.id, { onDelete: "set null" }),
    availableDays: jsonb("available_days").notNull().default([]), // string[] 'yyyy-MM-dd'
    preferredStart: varchar("preferred_start", { length: 5 }), // 'HH:mm'
    preferredEnd: varchar("preferred_end", { length: 5 }), // 'HH:mm'
    allDay: boolean("all_day").notNull().default(true),
    status: varchar("status", { length: 20 }).notNull().default("interested"), // interested | accepted | rejected
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idx_candidates_session_user").on(table.sessionId, table.userId),
    index("idx_candidates_user_status").on(table.userId, table.status),
  ],
);

export const campaignSessionsRelations = relations(campaignSessions, ({ one, many }) => ({
  campaign: one(campaigns, {
    fields: [campaignSessions.campaignId],
    references: [campaigns.id],
  }),
  master: one(users, {
    fields: [campaignSessions.masterId],
    references: [users.id],
  }),
  candidates: many(sessionCandidates),
}));

export const sessionCandidatesRelations = relations(sessionCandidates, ({ one }) => ({
  session: one(campaignSessions, {
    fields: [sessionCandidates.sessionId],
    references: [campaignSessions.id],
  }),
  user: one(users, {
    fields: [sessionCandidates.userId],
    references: [users.id],
  }),
  character: one(characters, {
    fields: [sessionCandidates.characterId],
    references: [characters.id],
  }),
}));

// =============================================================================
// TYPE EXPORTS
// =============================================================================

export type CampaignAudioTrack = typeof campaignAudioTracks.$inferSelect;
export type NewCampaignAudioTrack = typeof campaignAudioTracks.$inferInsert;

/** Histórico privado de notificações por jogador. */
export const playerNotifications = pgTable(
  "player_notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    url: text("url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_player_notifications_user_created").on(table.userId, table.createdAt)],
);

// =============================================================================
// ÁRVORE DE HABILIDADES DE CLASSE (Skill Tree Interativa)
// =============================================================================

/**
 * CLASS_SKILL_TREES — Definição de Árvore de Habilidades por Classe.
 * campaignId = null indica árvore global da Biblioteca do Mestre;
 * campaignId preenchido permite override/variação específica de campanha.
 */
export const classSkillTrees = pgTable(
  "class_skill_trees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    classId: uuid("class_id")
      .notNull()
      .references(() => rpgClasses.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 150 }).notNull(),
    description: text("description"),
    layoutMode: varchar("layout_mode", { length: 20 }).notNull().default("radial"),
    pointsPerLevel: integer("points_per_level").notNull().default(1),
    pointsByLevel: jsonb("points_by_level").$type<Record<string, number> | null>(),
    isPublished: boolean("is_published").notNull().default(true),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_skill_trees_class").on(table.classId),
    index("idx_skill_trees_campaign").on(table.campaignId),
  ],
);

/**
 * ABILITY_TEMPLATES — Catálogo reutilizável de Habilidades e Efeitos da Biblioteca do Mestre.
 */
export const abilityTemplates = pgTable(
  "ability_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    icon: varchar("icon", { length: 60 }).notNull().default("Sparkles"),
    category: varchar("category", { length: 30 }).notNull().default("offensive"),
    activationType: varchar("activation_type", { length: 20 }).notNull().default("passive"),
    resourceConfig: jsonb("resource_config").notNull().default({}),
    effects: jsonb("effects").notNull().default([]),
    tags: jsonb("tags").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("idx_ability_templates_campaign").on(table.campaignId)],
);

/**
 * SKILL_TREE_NODES — Nós individuais da árvore (root, minor, notable, keystone).
 */
export const skillTreeNodes = pgTable(
  "skill_tree_nodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => classSkillTrees.id, { onDelete: "cascade" }),
    templateId: uuid("template_id").references(() => abilityTemplates.id, { onDelete: "set null" }),
    slug: varchar("slug", { length: 100 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    icon: varchar("icon", { length: 60 }).notNull().default("Sparkles"),
    nodeType: varchar("node_type", { length: 20 }).notNull().default("minor"),
    branchName: varchar("branch_name", { length: 80 }),
    branchColor: varchar("branch_color", { length: 30 }).notNull().default("#8b5cf6"),
    x: real("x").notNull().default(0),
    y: real("y").notNull().default(0),
    tier: integer("tier").notNull().default(1),
    minLevel: integer("min_level").notNull().default(1),
    pointCost: integer("point_cost").notNull().default(1),
    maxRank: integer("max_rank").notNull().default(1),
    exclusiveGroup: varchar("exclusive_group", { length: 80 }),
    prerequisiteMode: varchar("prerequisite_mode", { length: 10 }).notNull().default("any"),
    activationType: varchar("activation_type", { length: 20 }).notNull().default("passive"),
    resourceConfig: jsonb("resource_config").notNull().default({}),
    effects: jsonb("effects").notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_skill_tree_nodes_tree").on(table.treeId),
    uniqueIndex("idx_skill_tree_nodes_tree_slug").on(table.treeId, table.slug),
  ],
);

/**
 * SKILL_TREE_EDGES — Conexões dirigidas de pré-requisito entre nós da árvore.
 */
export const skillTreeEdges = pgTable(
  "skill_tree_edges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => classSkillTrees.id, { onDelete: "cascade" }),
    sourceNodeId: uuid("source_node_id")
      .notNull()
      .references(() => skillTreeNodes.id, { onDelete: "cascade" }),
    targetNodeId: uuid("target_node_id")
      .notNull()
      .references(() => skillTreeNodes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_skill_tree_edges_tree").on(table.treeId),
    uniqueIndex("idx_skill_tree_edges_unique").on(
      table.treeId,
      table.sourceNodeId,
      table.targetNodeId,
    ),
  ],
);

/**
 * CHARACTER_SKILL_NODES — Alocações confirmadas de nós na árvore do personagem.
 */
export const characterSkillNodes = pgTable(
  "character_skill_nodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    treeId: uuid("tree_id")
      .notNull()
      .references(() => classSkillTrees.id, { onDelete: "cascade" }),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => skillTreeNodes.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull().default(1),
    unlockedAtLevel: integer("unlocked_at_level").notNull().default(1),
    lockedPermanent: boolean("locked_permanent").notNull().default(true),
    usesRemaining: integer("uses_remaining"),
    unlockedAt: timestamp("unlocked_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_char_skill_nodes_char").on(table.characterId),
    uniqueIndex("idx_char_skill_nodes_unique").on(table.characterId, table.nodeId),
  ],
);

/**
 * CHARACTER_SKILL_GRANTS — Rastreamento de itens, perícias e magias concedidos
 * por nós da Árvore de Habilidades para remoção cirúrgica no Respec sem afetar
 * itens comprados/manuais do jogador.
 */
export const characterSkillGrants = pgTable(
  "character_skill_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    characterId: uuid("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    nodeId: uuid("node_id")
      .notNull()
      .references(() => skillTreeNodes.id, { onDelete: "cascade" }),
    grantType: varchar("grant_type", { length: 20 }).notNull(), // "item" | "skill" | "spell"
    targetId: uuid("target_id").notNull(),
    quantity: integer("quantity").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("idx_char_skill_grants_char").on(table.characterId),
    index("idx_char_skill_grants_node").on(table.nodeId),
    uniqueIndex("idx_char_skill_grants_unique").on(
      table.characterId,
      table.nodeId,
      table.grantType,
      table.targetId,
    ),
  ],
);

// Relações da Árvore de Habilidades
export const classSkillTreesRelations = relations(classSkillTrees, ({ one, many }) => ({
  rpgClass: one(rpgClasses, {
    fields: [classSkillTrees.classId],
    references: [rpgClasses.id],
  }),
  campaign: one(campaigns, {
    fields: [classSkillTrees.campaignId],
    references: [campaigns.id],
  }),
  nodes: many(skillTreeNodes),
  edges: many(skillTreeEdges),
  allocations: many(characterSkillNodes),
}));

export const abilityTemplatesRelations = relations(abilityTemplates, ({ one, many }) => ({
  campaign: one(campaigns, {
    fields: [abilityTemplates.campaignId],
    references: [campaigns.id],
  }),
  nodes: many(skillTreeNodes),
}));

export const skillTreeNodesRelations = relations(skillTreeNodes, ({ one, many }) => ({
  tree: one(classSkillTrees, {
    fields: [skillTreeNodes.treeId],
    references: [classSkillTrees.id],
  }),
  template: one(abilityTemplates, {
    fields: [skillTreeNodes.templateId],
    references: [abilityTemplates.id],
  }),
  outgoingEdges: many(skillTreeEdges, { relationName: "skillTreeEdgeSource" }),
  incomingEdges: many(skillTreeEdges, { relationName: "skillTreeEdgeTarget" }),
  characterAllocations: many(characterSkillNodes),
}));

export const skillTreeEdgesRelations = relations(skillTreeEdges, ({ one }) => ({
  tree: one(classSkillTrees, {
    fields: [skillTreeEdges.treeId],
    references: [classSkillTrees.id],
  }),
  sourceNode: one(skillTreeNodes, {
    fields: [skillTreeEdges.sourceNodeId],
    references: [skillTreeNodes.id],
    relationName: "skillTreeEdgeSource",
  }),
  targetNode: one(skillTreeNodes, {
    fields: [skillTreeEdges.targetNodeId],
    references: [skillTreeNodes.id],
    relationName: "skillTreeEdgeTarget",
  }),
}));

export const characterSkillNodesRelations = relations(characterSkillNodes, ({ one }) => ({
  character: one(characters, {
    fields: [characterSkillNodes.characterId],
    references: [characters.id],
  }),
  tree: one(classSkillTrees, {
    fields: [characterSkillNodes.treeId],
    references: [classSkillTrees.id],
  }),
  node: one(skillTreeNodes, {
    fields: [characterSkillNodes.nodeId],
    references: [skillTreeNodes.id],
  }),
}));

export const characterSkillGrantsRelations = relations(characterSkillGrants, ({ one }) => ({
  character: one(characters, {
    fields: [characterSkillGrants.characterId],
    references: [characters.id],
  }),
  node: one(skillTreeNodes, {
    fields: [characterSkillGrants.nodeId],
    references: [skillTreeNodes.id],
  }),
}));

// =============================================================================
// PLUGINS DE SISTEMAS & PERSISTÊNCIA POLIGLOTA (Issue #118)
// =============================================================================

/**
 * INSTALLED_PLUGINS — Catálogo transacional de plugins instalados no Core.
 */
export const installedPlugins = pgTable(
  "installed_plugins",
  {
    id: varchar("id", { length: 64 }).primaryKey(),
    version: varchar("version", { length: 32 }).notNull(),
    sdkVersion: varchar("sdk_version", { length: 32 }).notNull().default("1.0.0"),
    enabled: boolean("enabled").notNull().default(true),
    isBuiltin: boolean("is_builtin").notNull().default(false),
    sourceType: varchar("source_type", { length: 30 }).notNull().default("registry"),
    sourceUrl: text("source_url"),
    checksumSha256: varchar("checksum_sha256", { length: 64 }),
    installedById: uuid("installed_by_id").references(() => users.id, { onDelete: "set null" }),
    installedAt: timestamp("installed_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_installed_plugins_enabled").on(table.enabled),
    index("idx_installed_plugins_source_type").on(table.sourceType),
  ],
);

/**
 * PLUGIN_DOCUMENT_BINDINGS — Vínculo de slots comerciais (user-slot) de PDFs de plugins
 * com documentos gerenciados pelo mestre em library_documents.
 */
export const pluginDocumentBindings = pgTable(
  "plugin_document_bindings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pluginId: varchar("plugin_id", { length: 64 })
      .notNull()
      .references(() => installedPlugins.id, { onDelete: "cascade" }),
    docKey: varchar("doc_key", { length: 100 }).notNull(),
    libraryDocumentId: uuid("library_document_id").references(() => libraryDocuments.id, {
      onDelete: "set null",
    }),
    campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
    boundById: uuid("bound_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_plugin_doc_bindings_plugin").on(table.pluginId),
    index("idx_plugin_doc_bindings_library_doc").on(table.libraryDocumentId),
    index("idx_plugin_doc_bindings_campaign").on(table.campaignId),
    uniqueIndex("idx_plugin_doc_bindings_plugin_doc_campaign").on(
      table.pluginId,
      table.docKey,
      table.campaignId,
    ),
  ],
);

/**
 * CHARACTER_REGISTRY — Registro relacional mínimo de ownership para fichas polimórficas
 * armazenadas no MongoDB (mesmo UUID compartilhado entre PG e MongoDB).
 */
export const characterRegistry = pgTable(
  "character_registry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    systemId: varchar("system_id", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_character_registry_owner").on(table.ownerId),
    index("idx_character_registry_system").on(table.systemId),
    index("idx_character_registry_owner_system").on(table.ownerId, table.systemId),
  ],
);

export const installedPluginsRelations = relations(installedPlugins, ({ one, many }) => ({
  installedBy: one(users, {
    fields: [installedPlugins.installedById],
    references: [users.id],
  }),
  documentBindings: many(pluginDocumentBindings),
}));

export const pluginDocumentBindingsRelations = relations(pluginDocumentBindings, ({ one }) => ({
  plugin: one(installedPlugins, {
    fields: [pluginDocumentBindings.pluginId],
    references: [installedPlugins.id],
  }),
  libraryDocument: one(libraryDocuments, {
    fields: [pluginDocumentBindings.libraryDocumentId],
    references: [libraryDocuments.id],
  }),
  campaign: one(campaigns, {
    fields: [pluginDocumentBindings.campaignId],
    references: [campaigns.id],
  }),
  boundBy: one(users, {
    fields: [pluginDocumentBindings.boundById],
    references: [users.id],
  }),
}));

export const characterRegistryRelations = relations(characterRegistry, ({ one }) => ({
  owner: one(users, {
    fields: [characterRegistry.ownerId],
    references: [users.id],
  }),
}));

export type InstalledPlugin = typeof installedPlugins.$inferSelect;
export type NewInstalledPlugin = typeof installedPlugins.$inferInsert;
export type PluginDocumentBinding = typeof pluginDocumentBindings.$inferSelect;
export type NewPluginDocumentBinding = typeof pluginDocumentBindings.$inferInsert;
export type CharacterRegistryEntry = typeof characterRegistry.$inferSelect;
export type NewCharacterRegistryEntry = typeof characterRegistry.$inferInsert;
