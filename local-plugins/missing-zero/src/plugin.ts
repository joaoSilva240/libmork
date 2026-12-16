import { BookOpen, Clapperboard, FileText, NotebookPen } from "lucide-react";
import { defineLibmorkPlugin } from "@libmork/sdk";
import type { CharacterSummary, RulesEngineAdapter } from "@libmork/sdk";
import { missingManifest } from "./manifest";
import { missingTheme } from "./theme";
import { canDeclareEpiphany, resolveTest, roll2d6 } from "./rules";
import { missingCharacterSchema, type MissingCharacterData } from "./character";
import { MissingCompendiumEditor, MissingDiceRollerModal, MissingHabitantCard, MissingHabitantCreateForm, MissingHabitantSheet, MissingInvestigationBoard, MissingSessionLedger, MissingSessionLog, MissingVoicePanel } from "./components";

export { missingCharacterSchema } from "./character";

const rules: RulesEngineAdapter<MissingCharacterData, { activeMemories: number; disappeared: boolean }> = {
  systemId: missingManifest.id,
  securityLevel: "level1_declarative",
  characterSchema: missingCharacterSchema,
  computeDerived(data) {
    const activeMemories = data.lines.filter((line) => !line.isErased).length;
    return { activeMemories, disappeared: data.status === "missing" || (data.lines.length > 0 && activeMemories === 0) };
  },
  roll(input) {
    const dice = roll2d6();
    const type = input.metadata?.testType === "probable" || input.metadata?.testType === "improbable" ? input.metadata.testType : "common";
    const result = resolveTest({ type, dice, supportGains: input.modifier });
    return { total: result.effectiveTotal, dice: dice.map((value) => ({ sides: 6, value, kept: value === result.selectedDie })), success: result.outcome === "gain", details: result.details, expression: type === "common" ? "1d6" : "2d6", metadata: { ...input.metadata, ...result } };
  },
  resolveAction(action, payload, ctx) {
    const data = ctx?.data;
    if (action === "test") {
      const dice = Array.isArray(payload.dice) ? payload.dice.map(Number) : roll2d6();
      const type = payload.type === "probable" || payload.type === "improbable" ? payload.type : "common";
      const result = resolveTest({ type, dice, supportGains: Number(payload.supportGains ?? 0) });
      return { success: true, roll: { total: result.effectiveTotal, dice: dice.map((value) => ({ sides: 6, value, kept: value === result.selectedDie })), success: result.outcome === "gain", details: result.details, expression: type === "common" ? "1d6" : "2d6", metadata: { ...result } }, logPayload: { action, ...result } };
    }
    if (!data) return { success: false, errors: ["A ficha do Habitante não foi fornecida."] };
    if (action === "erase_line") {
      const lineId = String(payload.lineId ?? "");
      const line = data.lines.find((item) => item.id === lineId);
      if (!line || line.isErased) return { success: false, errors: ["Linha de memória inválida ou já rasurada."] };
      const next = { ...data, lines: data.lines.map((item) => item.id === lineId ? { ...item, isErased: true, erasedAt: new Date().toISOString(), erasedReason: String(payload.reason ?? "") } : item) };
      return { success: true, data: next, summary: this.projectSummary(next), logPayload: { action, lineId, reason: payload.reason } };
    }
    if (action === "update_memory") {
      const lineId = String(payload.lineId ?? "");
      const next = { ...data, lines: data.lines.map((item) => item.id === lineId && !item.isErased ? { ...item, text: String(payload.text ?? "") } : item) };
      return { success: true, data: next, summary: this.projectSummary(next), logPayload: { action, lineId } };
    }
    return { success: false, errors: [`Ação MISSING desconhecida: ${action}`] };
  },
  projectSummary(data, derived) {
    const computed = derived ?? this.computeDerived(data);
    return { name: data.name, subtitle: "Habitante · MISSING — Edição ZERO", avatarUrl: data.portraitUrl, resources: [{ id: "memories", label: "Memórias", shortLabel: "MEM", current: computed.activeMemories, max: data.lines.length, tone: computed.disappeared ? "danger" : "info", primary: true }], conditions: computed.disappeared ? [{ id: "erased", name: "Apagado da existência", severity: "critical" }] : [], status: computed.disappeared ? "unknown" : "alive", tags: ["missing_zero"] } satisfies CharacterSummary;
  },
};

export const missingZeroPlugin = defineLibmorkPlugin({
  manifest: missingManifest,
  rules,
  themes: missingTheme,
  character: { creator: MissingHabitantCreateForm, card: MissingHabitantCard, sheet: MissingHabitantSheet },
  shield: { panels: [
    { id: "voice", label: "A Voz", shortLabel: "Voz", icon: Clapperboard, component: MissingVoicePanel },
    { id: "investigation", label: "Investigação", shortLabel: "Teia", icon: BookOpen, component: MissingInvestigationBoard },
    { id: "session-ledger", label: "Livro-razão", shortLabel: "Registro", icon: NotebookPen, component: MissingSessionLedger },
  ], sessionLogItem: MissingSessionLog },
  components: { diceRoller: MissingDiceRollerModal, compendiumEditor: MissingCompendiumEditor },
});

export default missingZeroPlugin;
