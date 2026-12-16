import { useState } from "react";
import { getLibmorkHost, type CharacterCreatorProps, type CharacterSheetProps, type CharacterCardProps, type ShieldPanelProps, type DiceRollerModalProps, type SessionLogItemProps, type CompendiumEditorProps } from "@libmork/sdk";
import type { InvestigationConnection, LedgerEvent, MissingClue, MissingHabitant, MissingScene } from "./types";
import { EQUIPMENT_TABLE_2D6 } from "./types";
import { canDeclareEpiphany, checkHabitantDisappearance, roll2d6, validateSceneDanger } from "./rules";
import type { MissingCharacterData } from "./character";

const card = "missing-zero-card rounded-sm border border-[#625946] bg-[#211f19] p-4 text-[#e9dfc5]";

export function MissingHabitantCreateForm({ onSubmit, onCancel, isSubmitting }: CharacterCreatorProps<MissingCharacterData>) {
  const [name, setName] = useState("");
  const [lines, setLines] = useState(5);
  const [error, setError] = useState("");
  const [equipments, setEquipments] = useState<MissingCharacterData["equipments"]>([
    { id: crypto.randomUUID(), slot: 1, name: "", notes: "", status: "active" },
    { id: crypto.randomUUID(), slot: 2, name: "", notes: "", status: "active" },
    { id: crypto.randomUUID(), slot: 3, name: "", notes: "", status: "active" },
  ]);
  const rollEquipment = (slot: 1 | 2 | 3) => {
    const [a, b] = roll2d6();
    const entry = EQUIPMENT_TABLE_2D6[a + b];
    setEquipments((current) => current.map((item) => item.slot === slot ? { ...item, name: entry.name, notes: entry.description } : item) as MissingCharacterData["equipments"]);
    getLibmorkHost().dice3d.roll([{ sides: 6, value: a }, { sides: 6, value: b }]);
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim().length < 2) { setError("O nome precisa ter ao menos 2 caracteres."); return; }
    const data: MissingCharacterData = { name: name.trim(), status: "active", lines: Array.from({ length: lines }, (_, i) => ({ id: crypto.randomUUID(), index: i + 1, text: "", isErased: false })), equipments };
    await onSubmit({ data, summary: { name: data.name, subtitle: "Habitante", resources: [{ id: "memories", label: "Memórias", current: lines, max: lines, tone: "info" }], conditions: [], status: "alive", tags: ["MISSING"] } });
  };
  return <form className={card} onSubmit={(e) => void submit(e)}><h2 className="mb-3 text-xl">Novo Habitante</h2><label className="block">Nome<input className="mt-1 w-full rounded border bg-transparent p-2" value={name} onChange={(e) => setName(e.target.value)} /></label><label className="mt-3 block">Linhas de memória<input type="number" min={5} max={10} value={lines} onChange={(e) => setLines(Math.max(5, Math.min(10, Number(e.target.value))))} /></label><div className="mt-4 grid gap-2">{equipments.map((item) => <div key={item.slot} className="flex gap-2"><input className="min-w-0 flex-1 rounded border bg-transparent p-2" aria-label={`Equipamento ${item.slot}`} placeholder="Equipamento" value={item.name} onChange={(e) => setEquipments((prev) => prev.map((x) => x.slot === item.slot ? { ...x, name: e.target.value } : x) as MissingCharacterData["equipments"])} /><button type="button" onClick={() => rollEquipment(item.slot)}>Rolar 2d6</button></div>)}</div>{error && <p role="alert" className="mt-2 text-red-300">{error}</p>}<div className="mt-4 flex gap-2"><button disabled={isSubmitting}>Criar ficha</button><button type="button" onClick={onCancel}>Cancelar</button></div></form>;
}

export function MissingHabitantCard({ character, compact, onOpen }: CharacterCardProps<MissingCharacterData>) {
  return <button type="button" className={`${card} text-left ${compact ? "p-2" : ""}`} onClick={() => onOpen?.(character.id)}><strong>{character.data.name}</strong><span className="ml-2 text-sm text-[#c5b99c]">{character.data.status === "missing" ? "Desaparecido" : `${character.data.lines.filter((line) => !line.isErased).length} memórias`}</span></button>;
}

export function MissingHabitantSheet({ character, readOnly, onChange, onPatch, onRoll }: CharacterSheetProps<MissingCharacterData>) {
  const data = character.data;
  const disappeared = data.status === "missing" || checkHabitantDisappearance(data.lines);
  const patchLine = (id: string, update: Partial<MissingHabitant["lines"][number]>) => {
    const lines = data.lines.map((line) => line.id === id ? { ...line, ...update } : line);
    void onChange({ ...data, lines }, { name: data.name, resources: [{ id: "memories", label: "Memórias", current: lines.filter((x) => !x.isErased).length, max: lines.length }], conditions: [], status: disappeared ? "unknown" : "alive" });
  };
  return <section className={card}><h2 className="text-2xl">{data.name}</h2><p className="mb-4 text-sm">{disappeared ? "Este habitante foi apagado." : "Registro de memórias · Edição ZERO"}</p><ol className="space-y-2">{data.lines.map((line) => <li key={line.id} className="flex gap-2"><span>{line.index}.</span><input aria-label={`Memória ${line.index}`} disabled={readOnly || line.isErased} className="min-w-0 flex-1 border-b border-dashed bg-transparent" value={line.text} onChange={(e) => patchLine(line.id, { text: e.target.value })} /><button disabled={readOnly || line.isErased} onClick={() => patchLine(line.id, { isErased: true, erasedAt: new Date().toISOString() })}>Rasurar</button></li>)}</ol><h3 className="mt-5 font-semibold">Equipamentos</h3>{data.equipments.map((item) => <p key={item.id}>{item.slot}. {item.name} {item.status === "lost" && "(perdido)"}</p>)}<button className="mt-4" onClick={() => void onRoll?.({ action: "test", type: "common", characterId: character.id })}>Abrir rolagem</button></section>;
}

export function MissingVoicePanel({ campaignState, onUpdateCampaignState }: ShieldPanelProps) {
  const state = campaignState ?? {};
  const scene = (state.activeScene ?? { id: crypto.randomUUID(), title: "Cena Inicial", campaignId: "", isActive: true, threats: [] }) as MissingScene;
  const [title, setTitle] = useState(scene.title);
  return <section className={card}><h2>A Voz · cena ativa</h2><label>Título<input value={title} onChange={(e) => setTitle(e.target.value)} /></label><p>Ameaças: {scene.threats.length} · perigo total {scene.threats.reduce((sum, threat) => sum + threat.dangerLevel, 0)}</p><button onClick={() => void onUpdateCampaignState?.({ activeScene: { ...scene, title }, voicePanelTouchedAt: new Date().toISOString() })}>Registrar cena</button></section>;
}

export function MissingInvestigationBoard({ campaignState, onUpdateCampaignState }: ShieldPanelProps) {
  const state = campaignState ?? {};
  const clues = (state.cluesBank ?? []) as MissingClue[];
  const connections = ((state.investigationWeb as { connections?: InvestigationConnection[] } | undefined)?.connections ?? []);
  const epiphany = canDeclareEpiphany(connections, Number(state.epiphanyStage ?? 1));
  return <section className={card}><h2>Teia de Investigação</h2><ul>{clues.map((clue) => <li key={clue.id}>{clue.title}</li>)}</ul><p>Conexões: {connections.length} · epifania {epiphany.canDeclare ? "disponível" : "ainda não disponível"}</p><button disabled={!epiphany.canDeclare} onClick={() => void onUpdateCampaignState?.({ epiphanyStage: Number(state.epiphanyStage ?? 1) + 1, lastEpiphanyAt: new Date().toISOString() })}>Declarar epifania</button></section>;
}

export function MissingSessionLedger({ campaignState }: ShieldPanelProps) {
  const entries = (campaignState?.ledger ?? []) as LedgerEvent[];
  return <section className={card}><h2>Livro-razão</h2><ol>{entries.map((entry) => <li key={entry.id}>{new Date(entry.timestamp).toLocaleString("pt-BR")} · {entry.eventType}</li>)}</ol>{entries.length === 0 && <p>Nenhuma ação registrada ainda.</p>}</section>;
}

export function MissingSessionLog({ entry, compact }: SessionLogItemProps) {
  return <article className={card}><strong>{String(entry.payload.eventType ?? entry.action)}</strong><p>{String(entry.payload.details ?? "Registro de sessão MISSING")}</p>{!compact && <time>{new Date(entry.createdAt).toLocaleString("pt-BR")}</time>}</article>;
}

export function MissingDiceRollerModal({ isOpen, onClose, onRolled, context }: DiceRollerModalProps) {
  const [type, setType] = useState<"common" | "probable" | "improbable">("common");
  if (!isOpen) return null;
  const roll = () => {
    const dice = roll2d6();
    const resolved = (awaitlessResolve(type, dice));
    getLibmorkHost().dice3d.roll(dice.map((value) => ({ sides: 6, value })));
    onRolled?.({ ...resolved, dice, context });
  };
  return <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/70"><section className={card}><h2>Rolagem MISSING · 2d6</h2><select value={type} onChange={(e) => setType(e.target.value as typeof type)}><option value="common">Comum</option><option value="probable">Provável</option><option value="improbable">Improvável</option></select><button onClick={roll}>Rolar</button><button onClick={onClose}>Fechar</button></section></div>;
}

function awaitlessResolve(type: "common" | "probable" | "improbable", dice: number[]) {
  const value = type === "common" ? dice[0] : type === "probable" ? Math.max(...dice) : Math.min(...dice);
  return { type, selectedDie: value, effectiveTotal: value, outcome: value >= 4 ? "gain" : "loss" };
}

export function MissingCompendiumEditor({ entry, mode, onSave, onCancel, isSubmitting }: CompendiumEditorProps) {
  const [name, setName] = useState(entry?.name ?? "");
  const [dangerLevel, setDangerLevel] = useState(Number(entry?.data.dangerLevel ?? 1));
  return <form className={card} onSubmit={(e) => { e.preventDefault(); void onSave({ name, data: { dangerLevel: Math.max(1, Math.min(3, dangerLevel)) } }); }}><h2>{mode === "create" ? "Novo registro" : "Editar registro"}</h2><input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome" /><label>Nível de perigo<select value={dangerLevel} onChange={(e) => setDangerLevel(Number(e.target.value))}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option></select></label><button disabled={isSubmitting}>Salvar</button><button type="button" onClick={onCancel}>Cancelar</button></form>;
}

export function validateThreats(threats: MissingScene["threats"]) { return validateSceneDanger(threats); }
