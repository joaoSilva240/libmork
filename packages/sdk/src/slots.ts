import type * as React from "react";
import { validatePluginManifest, type PluginManifest } from "./manifest.js";
import type { CharacterSummary, RulesEngineAdapter } from "./rules.js";
import type { PluginThemeDefinition } from "./theme.js";
import type { LibmorkHostBridge } from "./host.js";

/** Registro polimórfico de ficha persistido no MongoDB e entregue aos slots do plugin. */
export interface PluginCharacterRecord<TData = Record<string, unknown>> {
  id: string;
  systemId: string;
  schemaVersion: number;
  ownerId: string;
  campaignId?: string | null;
  summary: CharacterSummary;
  data: TData;
  createdAt?: string;
  updatedAt?: string;
}

/** Entrada polimórfica de compêndio do sistema armazenada no MongoDB (`compendium_entries`). */
export interface PluginCompendiumEntry<TData = Record<string, unknown>> {
  id: string;
  systemId: string;
  collectionType: string;
  origin: "plugin_seed" | "master_global" | "campaign_local";
  campaignId?: string | null;
  slug: string;
  name: string;
  tags?: string[];
  imageUrl?: string | null;
  data: TData;
  translation?: Record<string, unknown>;
  updatedAt?: string;
}

/** Evento de sessão registrado pelo sistema para renderização no `SessionLog`. */
export interface PluginSessionLogEntry<TPayload = Record<string, unknown>> {
  id: string;
  campaignId: string;
  systemId: string;
  action: string;
  actorId?: string | null;
  actorName?: string | null;
  characterId?: string | null;
  payload: TPayload;
  createdAt: string;
}

/** Props do slot de criação de personagem (`/player/characters/new?system=<id>`). */
export interface CharacterCreatorProps<TData = Record<string, unknown>> {
  systemId: string;
  campaignId?: string | null;
  initialData?: Partial<TData>;
  isSubmitting?: boolean;
  onSubmit: (payload: { data: TData; summary: CharacterSummary }) => Promise<void> | void;
  onCancel?: () => void;
}

/** Props do slot de card resumido exibido no dashboard do jogador e listagens. */
export interface CharacterCardProps<TData = Record<string, unknown>> {
  character: PluginCharacterRecord<TData>;
  compact?: boolean;
  selected?: boolean;
  onOpen?: (characterId: string) => void;
  onAction?: (action: string, payload?: Record<string, unknown>) => void;
}

/** Props do slot da ficha interativa completa do personagem. */
export interface CharacterSheetProps<TData = Record<string, unknown>> {
  character: PluginCharacterRecord<TData>;
  readOnly?: boolean;
  canEdit?: boolean;
  campaignId?: string | null;
  onChange: (nextData: TData, nextSummary?: CharacterSummary) => Promise<void> | void;
  onPatch?: (patch: Record<string, unknown>) => Promise<void> | void;
  onRoll?: (input: Record<string, unknown>) => Promise<void> | void;
}

/** Props do slot de visualização pública somente leitura da ficha compartilhada. */
export interface PublicSheetProps<TData = Record<string, unknown>> {
  character: PluginCharacterRecord<TData>;
  shareToken?: string;
  campaignName?: string;
}

/** Props do slot de inspeção e edição rápida de personagem/NPC no Escudo do Mestre. */
export interface ActorOverlayProps<TData = Record<string, unknown>> {
  actorId: string;
  actorKind: "character" | "npc";
  campaignId: string;
  character?: PluginCharacterRecord<TData>;
  canEdit?: boolean;
  onClose: () => void;
  onUpdate?: (nextData: TData, nextSummary?: CharacterSummary) => Promise<void> | void;
}

/** Props injetadas em cada painel de aba do Escudo do Mestre registrado pelo plugin. */
export interface ShieldPanelProps {
  campaignId: string;
  masterId: string;
  systemId: string;
  isActive?: boolean;
  campaignState?: Record<string, unknown>;
  onUpdateCampaignState?: (patch: Record<string, unknown>) => Promise<void> | void;
}

/** Assinatura compatível com ícones `lucide-react` ou SVG customizado nas abas do escudo. */
export type ShieldPanelIconComponent = React.ComponentType<{
  size?: number;
  className?: string;
  "aria-hidden"?: boolean;
}>;

/** Definição de uma aba customizada injetada no `ShieldTabContainer` do Escudo do Mestre. */
export interface ShieldPanelDefinition {
  id: string;
  label: string;
  shortLabel?: string;
  icon: ShieldPanelIconComponent;
  badge?: string | number;
  isLive?: boolean;
  liveTitle?: string;
  defaultVisible?: boolean;
  component: React.ComponentType<ShieldPanelProps>;
}

/** Props para uma área principal alternativa no Escudo do Mestre (`shield.mainView`). */
export interface ShieldMainViewProps {
  campaignId: string;
  masterId: string;
  systemId: string;
  campaignState?: Record<string, unknown>;
}

/** Props para renderização customizada de eventos do sistema no `SessionLog`. */
export interface SessionLogItemProps<TPayload = Record<string, unknown>> {
  entry: PluginSessionLogEntry<TPayload>;
  compact?: boolean;
}

/** Props do modal de rolagem de dados customizado do sistema. */
export interface DiceRollerModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId?: string | null;
  characterId?: string | null;
  initialExpression?: string;
  context?: Record<string, unknown>;
  onRolled?: (result: Record<string, unknown>) => void;
}

/** Props do editor/importador customizado de entradas de compêndio na Biblioteca. */
export interface CompendiumEditorProps<TData = Record<string, unknown>> {
  systemId: string;
  collectionType: string;
  campaignId?: string | null;
  entry?: PluginCompendiumEntry<TData> | null;
  mode: "create" | "edit";
  isSubmitting?: boolean;
  onSave: (entry: {
    name: string;
    slug?: string;
    tags?: string[];
    imageUrl?: string | null;
    data: TData;
  }) => Promise<void> | void;
  onCancel: () => void;
}

/** Slots React de personagem expostos pelo plugin. */
export interface PluginCharacterSlots<TData = Record<string, unknown>> {
  creator?: React.ComponentType<CharacterCreatorProps<TData>>;
  card?: React.ComponentType<CharacterCardProps<TData>>;
  sheet: React.ComponentType<CharacterSheetProps<TData>>;
  publicSheet?: React.ComponentType<PublicSheetProps<TData>>;
  actorOverlay?: React.ComponentType<ActorOverlayProps<TData>>;
}

/** Slots React opcionais do Escudo do Mestre expostos pelo plugin. */
export interface PluginShieldSlots {
  panels?: ShieldPanelDefinition[];
  mainView?: React.ComponentType<ShieldMainViewProps>;
  sessionLogItem?: React.ComponentType<SessionLogItemProps>;
}

/** Componentes auxiliares e editores específicos fornecidos pelo plugin. */
export interface PluginComponentSlots {
  diceRoller?: React.ComponentType<DiceRollerModalProps>;
  compendiumEditor?: React.ComponentType<CompendiumEditorProps>;
  skillTree?: React.ComponentType<Record<string, unknown>>;
  catalogPicker?: React.ComponentType<Record<string, unknown>>;
}

/** Definição completa de um plugin em runtime carregado pelo Core do Libmork. */
export interface LibmorkPluginDefinition<
  TData = Record<string, unknown>,
  TDerived = Record<string, unknown>,
> {
  manifest: PluginManifest;
  rules: RulesEngineAdapter<TData, TDerived>;
  themes?: PluginThemeDefinition[];
  character: PluginCharacterSlots<TData>;
  shield?: PluginShieldSlots;
  components?: PluginComponentSlots;
  onMount?: (host: LibmorkHostBridge) => void | Promise<void>;
  onUnmount?: () => void | Promise<void>;
}

function isValidComponentType(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value === "object" && value !== null) {
    // Suporta componentes React encapsulados por React.memo / React.forwardRef
    return "$$typeof" in value;
  }
  return false;
}

/**
 * Valida e registra uma definição completa de plugin `@libmork/sdk`.
 * Garante coerência estrutural entre `manifest`, `rules`, `themes` e slots obrigatórios.
 */
export function defineLibmorkPlugin<
  TData = Record<string, unknown>,
  TDerived = Record<string, unknown>,
>(definition: LibmorkPluginDefinition<TData, TDerived>): LibmorkPluginDefinition<TData, TDerived> {
  const manifestResult = validatePluginManifest(definition.manifest);
  if (!manifestResult.ok) {
    const formatted = manifestResult.issues
      .map((issue) => `${issue.path}: ${issue.message}`)
      .join("; ");
    throw new Error(`Manifesto inválido em defineLibmorkPlugin: ${formatted}`);
  }

  const manifestId = manifestResult.data.id;

  if (!definition.rules || definition.rules.systemId !== manifestId) {
    throw new Error(
      `rules.systemId ("${definition.rules?.systemId ?? ""}") deve corresponder a manifest.id ("${manifestId}").`,
    );
  }

  if (!definition.character || !isValidComponentType(definition.character.sheet)) {
    throw new Error(`Plugin "${manifestId}" deve fornecer um componente React em character.sheet.`);
  }

  if (definition.themes) {
    const seenThemeIds = new Set<string>();
    for (const theme of definition.themes) {
      if (theme.systemId !== manifestId) {
        throw new Error(
          `Tema "${theme.id}" possui systemId ("${theme.systemId}") diferente de manifest.id ("${manifestId}").`,
        );
      }
      if (seenThemeIds.has(theme.id)) {
        throw new Error(`Tema duplicado "${theme.id}" registrado em defineLibmorkPlugin.`);
      }
      seenThemeIds.add(theme.id);
    }
  }

  if (definition.shield?.panels) {
    const seenPanelIds = new Set<string>();
    for (const panel of definition.shield.panels) {
      if (seenPanelIds.has(panel.id)) {
        throw new Error(
          `Painel de escudo duplicado "${panel.id}" registrado em defineLibmorkPlugin.`,
        );
      }
      seenPanelIds.add(panel.id);
    }
  }

  return definition;
}
