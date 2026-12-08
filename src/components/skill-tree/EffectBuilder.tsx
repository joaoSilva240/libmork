"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import {
  SKILL_ATTRIBUTE_KEYS,
  SKILL_ROLL_SCOPES,
  SKILL_STAT_KEYS,
  type SkillAttributeKey,
  type SkillNodeEffect,
  type SkillRollScope,
  type SkillStatKey,
} from "@/lib/skill-tree/types";
import { formatSkillEffectLabel } from "./SkillTreeIcons";

export interface EffectBuilderProps {
  effects: SkillNodeEffect[];
  onChange: (nextEffects: SkillNodeEffect[]) => void;
}

type CatalogKind = "skills" | "spells" | "items" | "conditions";
type CatalogOption = { id: string; name: string };

const catalogCache: Partial<Record<CatalogKind, CatalogOption[]>> = {};
const catalogInFlight: Partial<Record<CatalogKind, Promise<CatalogOption[]>>> = {};

async function fetchLibraryOptions(kind: CatalogKind): Promise<CatalogOption[]> {
  if (catalogCache[kind]) return catalogCache[kind]!;
  if (catalogInFlight[kind]) return catalogInFlight[kind]!;

  const promise = (async () => {
    try {
      const res = await fetch(`/api/content/${kind}`, { credentials: "include" });
      if (!res.ok) return [];
      const json = await res.json();
      const rawList = Array.isArray(json?.data) ? json.data : [];
      const mapped: CatalogOption[] = rawList
        .filter(
          (entry: unknown): entry is { id: string; name: string } =>
            Boolean(
              entry &&
                typeof entry === "object" &&
                typeof (entry as { id?: unknown }).id === "string" &&
                typeof (entry as { name?: unknown }).name === "string",
            ),
        )
        .map((entry: { id: string; name: string }) => ({
          id: entry.id,
          name: entry.name.trim(),
        }))
        .filter((entry: CatalogOption) => entry.name.length > 0);

      catalogCache[kind] = mapped;
      return mapped;
    } catch {
      return [];
    } finally {
      delete catalogInFlight[kind];
    }
  })();

  catalogInFlight[kind] = promise;
  return promise;
}

const EFFECT_TYPE_OPTIONS: Array<{ value: SkillNodeEffect["type"]; label: string }> = [
  { value: "attribute_bonus", label: "Bônus de Atributo" },
  { value: "stat_bonus", label: "Bônus de Status (HP/Mana/Bloqueio/CA)" },
  { value: "roll_modifier", label: "Modificador de Rolagem" },
  { value: "grant_item", label: "Conceder Item / Equipamento" },
  { value: "grant_skill", label: "Conceder Perícia" },
  { value: "grant_spell", label: "Conceder Magia" },
  { value: "spell_circle_unlock", label: "Desbloquear Círculo de Magia" },
  { value: "grant_condition_immunity", label: "Imunidade a Condição" },
  { value: "narrative", label: "Vantagem / Efeito Narrativo" },
];

const ATTRIBUTE_LABELS: Record<SkillAttributeKey, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

const STAT_LABELS: Record<SkillStatKey, string> = {
  hp_max: "HP Máximo",
  mana_max: "Mana Máxima",
  block: "Bloqueio",
  armor_class: "CA (Classe de Armadura)",
  speed: "Deslocamento",
  extra_trained_skills: "Perícias Treinadas Extras",
};

const SCOPE_LABELS: Record<SkillRollScope, string> = {
  attack: "Ataque",
  damage: "Dano",
  skill: "Perícia",
  save: "Salvaguarda",
};

function createDefaultEffect(type: SkillNodeEffect["type"]): SkillNodeEffect {
  switch (type) {
    case "attribute_bonus":
      return { type: "attribute_bonus", attribute: "forca", value: 1, perRank: true };
    case "stat_bonus":
      return { type: "stat_bonus", stat: "hp_max", value: 4, perRank: true };
    case "roll_modifier":
      return { type: "roll_modifier", scope: "damage", expression: "+1d6", label: "Bônus de Dano" };
    case "grant_item":
      return { type: "grant_item", itemName: "", quantity: 1 };
    case "spell_circle_unlock":
      return { type: "spell_circle_unlock", maxCircle: 2 };
    case "grant_skill":
      return { type: "grant_skill", skillName: "" };
    case "grant_spell":
      return { type: "grant_spell", spellName: "" };
    case "grant_condition_immunity":
      return { type: "grant_condition_immunity", conditionName: "" };
    case "narrative":
      return { type: "narrative", summary: "" };
  }
}

export function EffectBuilder({ effects, onChange }: EffectBuilderProps) {
  const uid = useId();
  const [catalogOptions, setCatalogOptions] = useState<Record<CatalogKind, CatalogOption[]>>({
    skills: catalogCache.skills ?? [],
    spells: catalogCache.spells ?? [],
    items: catalogCache.items ?? [],
    conditions: catalogCache.conditions ?? [],
  });

  // Carrega sob demanda apenas as listas realmente usadas nos efeitos atuais
  const neededKinds = useMemo(() => {
    const kinds = new Set<CatalogKind>();
    for (const ef of effects) {
      if (ef.type === "grant_skill") kinds.add("skills");
      if (ef.type === "grant_spell") kinds.add("spells");
      if (ef.type === "grant_item") kinds.add("items");
      if (ef.type === "grant_condition_immunity") kinds.add("conditions");
    }
    return Array.from(kinds);
  }, [effects]);

  useEffect(() => {
    let cancelled = false;
    for (const kind of neededKinds) {
      if (catalogOptions[kind].length > 0) continue;
      void fetchLibraryOptions(kind).then((list) => {
        if (!cancelled && list.length > 0) {
          setCatalogOptions((prev) => ({ ...prev, [kind]: list }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [neededKinds, catalogOptions]);

  const matchOptionId = (kind: CatalogKind, typedName: string): string | null => {
    const clean = typedName.trim().toLowerCase();
    if (!clean) return null;
    const found = catalogOptions[kind].find((opt) => opt.name.toLowerCase() === clean);
    return found?.id ?? null;
  };

  const handleAdd = (type: SkillNodeEffect["type"]) => {
    onChange([...effects, createDefaultEffect(type)]);
  };

  const handleUpdate = (index: number, next: SkillNodeEffect) => {
    const copy = [...effects];
    copy[index] = next;
    onChange(copy);
  };

  const handleRemove = (index: number) => {
    onChange(effects.filter((_, idx) => idx !== index));
  };

  const inputClass =
    "w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-xs text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none";

  const skillsListId = `${uid}-skills-list`;
  const spellsListId = `${uid}-spells-list`;
  const itemsListId = `${uid}-items-list`;
  const conditionsListId = `${uid}-conditions-list`;

  return (
    <div data-testid="effect-builder" className="space-y-2">
      {/* Datalists pesquisáveis alimentados pela Biblioteca real */}
      {catalogOptions.skills.length > 0 && (
        <datalist id={skillsListId}>
          {catalogOptions.skills.map((opt) => (
            <option key={opt.id} value={opt.name} />
          ))}
        </datalist>
      )}
      {catalogOptions.spells.length > 0 && (
        <datalist id={spellsListId}>
          {catalogOptions.spells.slice(0, 250).map((opt) => (
            <option key={opt.id} value={opt.name} />
          ))}
        </datalist>
      )}
      {catalogOptions.items.length > 0 && (
        <datalist id={itemsListId}>
          {catalogOptions.items.slice(0, 250).map((opt) => (
            <option key={opt.id} value={opt.name} />
          ))}
        </datalist>
      )}
      {catalogOptions.conditions.length > 0 && (
        <datalist id={conditionsListId}>
          {catalogOptions.conditions.map((opt) => (
            <option key={opt.id} value={opt.name} />
          ))}
        </datalist>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-secondary-muted">
          <Sparkles size={11} className="text-accent" aria-hidden="true" />
          <span>Efeitos Mecânicos ({effects.length})</span>
        </span>
      </div>

      {effects.length === 0 ? (
        <p className="rounded-lg border border-dashed border-dominant-border bg-dominant-deep/40 px-2.5 py-2 text-[11px] text-secondary-muted italic">
          Nenhum efeito configurado. Adicione um efeito abaixo.
        </p>
      ) : (
        <div className="space-y-2">
          {effects.map((effect, idx) => (
            <div
              key={idx}
              data-testid={`effect-builder-row-${idx}`}
              className="rounded-lg border border-dominant-border bg-dominant-deep/75 p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-1.5">
                <select
                  aria-label={`Tipo do efeito ${idx + 1}`}
                  value={effect.type}
                  onChange={(e) =>
                    handleUpdate(idx, createDefaultEffect(e.target.value as SkillNodeEffect["type"]))
                  }
                  className="flex-1 rounded border border-secondary-border bg-secondary-card px-2 py-0.5 text-[11px] font-semibold text-secondary-pure focus:border-accent focus:outline-none"
                >
                  {EFFECT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid={`effect-builder-remove-${idx}`}
                  onClick={() => handleRemove(idx)}
                  aria-label={`Remover efeito ${idx + 1}`}
                  title="Remover efeito"
                  className="rounded p-1 text-rose-400 hover:bg-rose-950/60 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>

              {effect.type === "attribute_bonus" && (
                <div className="grid grid-cols-[1fr_72px] gap-1.5 items-center">
                  <select
                    aria-label="Atributo do bônus"
                    value={effect.attribute}
                    onChange={(e) =>
                      handleUpdate(idx, {
                        ...effect,
                        attribute: e.target.value as SkillAttributeKey,
                      })
                    }
                    className={inputClass}
                  >
                    {SKILL_ATTRIBUTE_KEYS.map((attr) => (
                      <option key={attr} value={attr}>
                        {ATTRIBUTE_LABELS[attr]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label="Valor do bônus de atributo"
                    value={effect.value}
                    onChange={(e) =>
                      handleUpdate(idx, { ...effect, value: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                  <label className="col-span-2 inline-flex items-center gap-1.5 text-[10px] text-secondary-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effect.perRank !== false}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, perRank: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    <span>Multiplicar pelo rank do nó</span>
                  </label>
                </div>
              )}

              {effect.type === "stat_bonus" && (
                <div className="grid grid-cols-[1fr_72px] gap-1.5 items-center">
                  <select
                    aria-label="Status do bônus"
                    value={effect.stat}
                    onChange={(e) =>
                      handleUpdate(idx, { ...effect, stat: e.target.value as SkillStatKey })
                    }
                    className={inputClass}
                  >
                    {SKILL_STAT_KEYS.map((st) => (
                      <option key={st} value={st}>
                        {STAT_LABELS[st]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label="Valor do bônus de status"
                    value={effect.value}
                    onChange={(e) =>
                      handleUpdate(idx, { ...effect, value: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                  <label className="col-span-2 inline-flex items-center gap-1.5 text-[10px] text-secondary-muted cursor-pointer">
                    <input
                      type="checkbox"
                      checked={effect.perRank !== false}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, perRank: e.target.checked })
                      }
                      className="accent-accent"
                    />
                    <span>Multiplicar pelo rank do nó</span>
                  </label>
                </div>
              )}

              {effect.type === "roll_modifier" && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Escopo da rolagem"
                      value={effect.scope}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, scope: e.target.value as SkillRollScope })
                      }
                      className={inputClass}
                    >
                      {SKILL_ROLL_SCOPES.map((sc) => (
                        <option key={sc} value={sc}>
                          {SCOPE_LABELS[sc]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      aria-label="Expressão do modificador"
                      placeholder="Ex: +1d6"
                      value={effect.expression}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, expression: e.target.value })
                      }
                      className={inputClass}
                    />
                  </div>
                  <input
                    type="text"
                    aria-label="Rótulo do modificador"
                    placeholder="Ex: Ataque Furtivo"
                    value={effect.label}
                    onChange={(e) => handleUpdate(idx, { ...effect, label: e.target.value })}
                    className={inputClass}
                  />
                </div>
              )}

              {effect.type === "grant_item" && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-[1fr_68px] gap-1.5">
                    <input
                      type="text"
                      list={catalogOptions.items.length > 0 ? itemsListId : undefined}
                      aria-label="Nome do item concedido"
                      placeholder="Buscar ou criar item (ex: Escudo de Aço)"
                      value={effect.itemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        handleUpdate(idx, {
                          ...effect,
                          itemName: val,
                          itemId: matchOptionId("items", val),
                        });
                      }}
                      className={inputClass}
                    />
                    <input
                      type="number"
                      min={1}
                      max={99}
                      aria-label="Quantidade do item"
                      value={effect.quantity ?? 1}
                      onChange={(e) =>
                        handleUpdate(idx, {
                          ...effect,
                          quantity: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      aria-label="Rolagem de acerto do item"
                      placeholder="Acerto (ex: 1d20+@forca)"
                      value={effect.hitRoll ?? ""}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, hitRoll: e.target.value || null })
                      }
                      className={inputClass}
                    />
                    <input
                      type="text"
                      aria-label="Rolagem de dano do item"
                      placeholder="Dano (ex: 1d8+@forca)"
                      value={effect.damageRoll ?? ""}
                      onChange={(e) =>
                        handleUpdate(idx, { ...effect, damageRoll: e.target.value || null })
                      }
                      className={inputClass}
                    />
                  </div>
                  <input
                    type="text"
                    aria-label="Descrição do item concedido"
                    placeholder="Descrição opcional do item..."
                    value={effect.description ?? ""}
                    onChange={(e) =>
                      handleUpdate(idx, { ...effect, description: e.target.value || undefined })
                    }
                    className={inputClass}
                  />
                </div>
              )}

              {effect.type === "spell_circle_unlock" && (
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-secondary-muted">
                    Libera Magias até o Círculo:
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    aria-label="Círculo máximo de magia desbloqueado"
                    value={effect.maxCircle}
                    onChange={(e) =>
                      handleUpdate(idx, {
                        ...effect,
                        maxCircle: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                      })
                    }
                    className={`${inputClass} w-20`}
                  />
                </div>
              )}

              {effect.type === "grant_skill" && (
                <input
                  type="text"
                  list={catalogOptions.skills.length > 0 ? skillsListId : undefined}
                  aria-label="Nome da perícia concedida"
                  placeholder="Buscar perícia na biblioteca (ex: Furtividade, Stealth)"
                  value={effect.skillName}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleUpdate(idx, {
                      ...effect,
                      skillName: val,
                      skillId: matchOptionId("skills", val),
                    });
                  }}
                  className={inputClass}
                />
              )}

              {effect.type === "grant_spell" && (
                <input
                  type="text"
                  list={catalogOptions.spells.length > 0 ? spellsListId : undefined}
                  aria-label="Nome da magia concedida"
                  placeholder="Buscar magia na biblioteca (ex: Bola de Fogo)"
                  value={effect.spellName}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleUpdate(idx, {
                      ...effect,
                      spellName: val,
                      spellId: matchOptionId("spells", val),
                    });
                  }}
                  className={inputClass}
                />
              )}

              {effect.type === "grant_condition_immunity" && (
                <input
                  type="text"
                  list={catalogOptions.conditions.length > 0 ? conditionsListId : undefined}
                  aria-label="Nome da condição imune"
                  placeholder="Condição (ex: Envenenado, Amedrontado, Poisoned)"
                  value={effect.conditionName}
                  onChange={(e) => {
                    const val = e.target.value;
                    handleUpdate(idx, {
                      ...effect,
                      conditionName: val,
                      conditionId: matchOptionId("conditions", val),
                    });
                  }}
                  className={inputClass}
                />
              )}

              {effect.type === "narrative" && (
                <textarea
                  rows={2}
                  aria-label="Resumo narrativo do efeito"
                  placeholder="Descreva a vantagem ou regra especial..."
                  value={effect.summary}
                  onChange={(e) => handleUpdate(idx, { ...effect, summary: e.target.value })}
                  className={inputClass}
                />
              )}

              <p className="text-[10px] text-emerald-300">
                Prévia: {formatSkillEffectLabel(effect)}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Botões rápidos de adicionar efeito */}
      <div className="flex flex-wrap items-center gap-1 pt-0.5">
        <button
          type="button"
          data-testid="effect-builder-add-attribute"
          onClick={() => handleAdd("attribute_bonus")}
          className="inline-flex items-center gap-1 rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[10px] font-semibold text-secondary-pure hover:border-accent hover:text-accent-hover cursor-pointer"
        >
          <Plus size={11} aria-hidden="true" />
          <span>Atributo</span>
        </button>
        <button
          type="button"
          data-testid="effect-builder-add-stat"
          onClick={() => handleAdd("stat_bonus")}
          className="inline-flex items-center gap-1 rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[10px] font-semibold text-secondary-pure hover:border-accent hover:text-accent-hover cursor-pointer"
        >
          <Plus size={11} aria-hidden="true" />
          <span>Status</span>
        </button>
        <button
          type="button"
          data-testid="effect-builder-add-roll"
          onClick={() => handleAdd("roll_modifier")}
          className="inline-flex items-center gap-1 rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[10px] font-semibold text-secondary-pure hover:border-accent hover:text-accent-hover cursor-pointer"
        >
          <Plus size={11} aria-hidden="true" />
          <span>Rolagem</span>
        </button>
        <button
          type="button"
          data-testid="effect-builder-add-item"
          onClick={() => handleAdd("grant_item")}
          className="inline-flex items-center gap-1 rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[10px] font-semibold text-secondary-pure hover:border-accent hover:text-accent-hover cursor-pointer"
        >
          <Plus size={11} aria-hidden="true" />
          <span>Item</span>
        </button>
        <button
          type="button"
          data-testid="effect-builder-add-narrative"
          onClick={() => handleAdd("narrative")}
          className="inline-flex items-center gap-1 rounded border border-secondary-border bg-secondary-card px-2 py-1 text-[10px] font-semibold text-secondary-pure hover:border-accent hover:text-accent-hover cursor-pointer"
        >
          <Plus size={11} aria-hidden="true" />
          <span>Narrativo</span>
        </button>
      </div>
    </div>
  );
}
