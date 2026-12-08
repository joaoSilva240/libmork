"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Copy,
  GitBranch,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Spinner } from "@/components/ui";
import {
  ABILITY_TEMPLATE_CATEGORIES,
  SKILL_ACTIVATION_TYPES,
  SKILL_REST_TYPES,
  type AbilityTemplateCategory,
  type AbilityTemplateDTO,
  type SkillActivationType,
  type SkillNodeEffect,
  type SkillRestType,
} from "@/lib/skill-tree/types";
import { EffectBuilder } from "./EffectBuilder";
import { SkillTreeIcon, SkillTreeIconPicker, formatSkillEffectLabel } from "./SkillTreeIcons";

export interface AbilityTemplateCatalogProps {
  basePath?: string;
  campaignId?: string | null;
  onInsertIntoTree?: (template: AbilityTemplateDTO) => void;
}

const CATEGORY_LABELS: Record<AbilityTemplateCategory, string> = {
  offensive: "Ofensiva",
  defensive: "Defensiva",
  utility: "Utilidade",
  magic: "Mágica",
  social: "Social",
};

const ACTIVATION_LABELS: Record<SkillActivationType, string> = {
  passive: "Passiva",
  active: "Ativa",
  reaction: "Reação",
};

export function AbilityTemplateCatalog({
  basePath = "/api/content",
  campaignId = null,
  onInsertIntoTree,
}: AbilityTemplateCatalogProps) {
  const endpointBase = `${basePath}/ability-templates`;
  const [templates, setTemplates] = useState<AbilityTemplateDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [activationFilter, setActivationFilter] = useState<string>("all");

  // Modal de criação / edição
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [icon, setIcon] = useState("Sparkles");
  const [category, setCategory] = useState<AbilityTemplateCategory>("offensive");
  const [activationType, setActivationType] = useState<SkillActivationType>("passive");
  const [manaCost, setManaCost] = useState("0");
  const [actionCost, setActionCost] = useState("2");
  const [usesPerRest, setUsesPerRest] = useState("");
  const [restType, setRestType] = useState<SkillRestType>("short");
  const [rollExpression, setRollExpression] = useState("");
  const [attackExpression, setAttackExpression] = useState("");
  const [damageExpression, setDamageExpression] = useState("");
  const [damageType, setDamageType] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [effects, setEffects] = useState<SkillNodeEffect[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const loadTemplates = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const qs = campaignId ? "?includeGlobal=true" : "";
      const res = await fetch(`${endpointBase}${qs}`, { credentials: "include" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Erro ao carregar catálogo de habilidades.");
        return;
      }
      setTemplates(Array.isArray(json.data) ? (json.data as AbilityTemplateDTO[]) : []);
    } catch {
      setError("Erro de conexão ao carregar catálogo.");
    } finally {
      setIsLoading(false);
    }
  }, [endpointBase, campaignId]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const openCreateModal = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setIcon("Sparkles");
    setCategory("offensive");
    setActivationType("passive");
    setManaCost("0");
    setActionCost("2");
    setUsesPerRest("");
    setRestType("short");
    setRollExpression("");
    setAttackExpression("");
    setDamageExpression("");
    setDamageType("");
    setTagsText("");
    setEffects([]);
    setShowModal(true);
  };

  const openEditModal = (tpl: AbilityTemplateDTO, duplicate = false) => {
    setEditingId(duplicate ? null : tpl.id);
    setName(duplicate ? `${tpl.name} (Cópia)` : tpl.name);
    setDescription(tpl.description ?? "");
    setIcon(tpl.icon || "Sparkles");
    setCategory(tpl.category || "offensive");
    setActivationType(tpl.activationType || "passive");
    setManaCost(String(tpl.resourceConfig?.manaCost ?? 0));
    setActionCost(String(tpl.resourceConfig?.actionCost ?? 2));
    setUsesPerRest(
      tpl.resourceConfig?.usesPerRest ? String(tpl.resourceConfig.usesPerRest) : "",
    );
    setRestType(tpl.resourceConfig?.restType ?? "short");
    setRollExpression(tpl.resourceConfig?.rollExpression ?? "");
    setAttackExpression(tpl.resourceConfig?.attackExpression ?? "");
    setDamageExpression(tpl.resourceConfig?.damageExpression ?? "");
    setDamageType(tpl.resourceConfig?.damageType ?? "");
    setTagsText((tpl.tags ?? []).join(", "));
    setEffects(Array.isArray(tpl.effects) ? tpl.effects : []);
    setShowModal(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    setError(null);

    const resourceConfig =
      activationType === "passive"
        ? {}
        : {
            manaCost: Math.max(0, Number(manaCost) || 0),
            actionCost: Math.max(0, Number(actionCost) || 0),
            usesPerRest: usesPerRest.trim() ? Math.max(1, Number(usesPerRest) || 1) : undefined,
            restType,
            rollExpression: rollExpression.trim() || undefined,
            attackExpression: attackExpression.trim() || undefined,
            damageExpression: damageExpression.trim() || undefined,
            damageType: damageType.trim() || undefined,
          };

    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      campaignId: campaignId ?? null,
      name: name.trim(),
      description: description.trim() || null,
      icon,
      category,
      activationType,
      resourceConfig,
      effects,
      tags,
    };

    try {
      const url = editingId ? `${endpointBase}/${editingId}` : endpointBase;
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Erro ao salvar template de habilidade.");
        return;
      }

      setShowModal(false);
      await loadTemplates();
    } catch {
      setError("Erro de conexão ao salvar template.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Remover este template de habilidade do catálogo?")) return;
    try {
      const res = await fetch(`${endpointBase}/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setTemplates((prev) => prev.filter((t) => t.id !== id));
      } else {
        const json = await res.json().catch(() => null);
        setError(json?.error || "Erro ao remover template.");
      }
    } catch {
      setError("Erro de conexão ao remover template.");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (categoryFilter !== "all" && tpl.category !== categoryFilter) return false;
      if (activationFilter !== "all" && tpl.activationType !== activationFilter) return false;
      if (q) {
        const inName = tpl.name.toLowerCase().includes(q);
        const inDesc = (tpl.description ?? "").toLowerCase().includes(q);
        const inTags = (tpl.tags ?? []).some((t) => t.toLowerCase().includes(q));
        if (!inName && !inDesc && !inTags) return false;
      }
      return true;
    });
  }, [templates, search, categoryFilter, activationFilter]);

  return (
    <div data-testid="ability-template-catalog" className="space-y-4">
      {/* Toolbar de busca e criação */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dominant-border bg-secondary-card p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px]">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-secondary-muted"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar habilidade ou tag..."
              aria-label="Buscar no catálogo de habilidades"
              className="w-full rounded-lg border border-secondary-border bg-dominant-deep py-1.5 pl-8 pr-3 text-xs text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
            />
          </div>

          <select
            aria-label="Filtrar por categoria"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs text-secondary-pure focus:border-accent focus:outline-none"
          >
            <option value="all">Todas Categorias</option>
            {ABILITY_TEMPLATE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por ativação"
            value={activationFilter}
            onChange={(e) => setActivationFilter(e.target.value)}
            className="rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs text-secondary-pure focus:border-accent focus:outline-none"
          >
            <option value="all">Todas Ativações</option>
            {SKILL_ACTIVATION_TYPES.map((act) => (
              <option key={act} value={act}>
                {ACTIVATION_LABELS[act]}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          data-testid="ability-catalog-new-btn"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 cursor-pointer"
        >
          <Plus size={14} aria-hidden="true" />
          <span>Nova Habilidade</span>
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-700/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12">
          <Spinner size="md" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-dominant-border bg-secondary-card/40 py-12 text-center space-y-2">
          <Sparkles size={22} className="mx-auto text-secondary-muted" aria-hidden="true" />
          <p className="text-sm font-semibold text-secondary-pure">
            Nenhuma habilidade reutilizável cadastrada ainda
          </p>
          <p className="text-xs text-secondary-muted">
            Crie habilidades e efeitos reutilizáveis para inseri-los rapidamente em qualquer Árvore
            de Classe.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              className="flex flex-col justify-between rounded-xl border border-dominant-border bg-secondary-card p-3.5 space-y-2.5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-accent/40 bg-dominant-deep text-accent-hover">
                      <SkillTreeIcon name={tpl.icon} size={17} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="truncate text-sm font-bold text-secondary-pure">{tpl.name}</h4>
                      <div className="flex items-center gap-1.5 text-[10px] text-secondary-muted">
                        <span>{CATEGORY_LABELS[tpl.category] ?? tpl.category}</span>
                        <span>·</span>
                        <span>{ACTIVATION_LABELS[tpl.activationType] ?? tpl.activationType}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {tpl.description && (
                  <p className="line-clamp-2 text-xs text-secondary-offwhite">{tpl.description}</p>
                )}

                {Array.isArray(tpl.effects) && tpl.effects.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {tpl.effects.slice(0, 3).map((ef, idx) => (
                      <span
                        key={idx}
                        className="rounded border border-emerald-700/40 bg-emerald-950/40 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300"
                      >
                        {formatSkillEffectLabel(ef)}
                      </span>
                    ))}
                    {tpl.effects.length > 3 && (
                      <span className="text-[10px] text-secondary-muted">
                        +{tpl.effects.length - 3}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-dominant-border pt-2.5 text-xs">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(tpl, false)}
                    title="Editar habilidade"
                    aria-label={`Editar ${tpl.name}`}
                    className="rounded border border-secondary-border bg-dominant-deep p-1.5 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
                  >
                    <Pencil size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(tpl, true)}
                    title="Duplicar habilidade"
                    aria-label={`Duplicar ${tpl.name}`}
                    className="rounded border border-secondary-border bg-dominant-deep p-1.5 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
                  >
                    <Copy size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(tpl.id)}
                    title="Excluir habilidade"
                    aria-label={`Excluir ${tpl.name}`}
                    className="rounded border border-rose-800/60 bg-rose-950/30 p-1.5 text-rose-400 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                </div>

                {onInsertIntoTree && (
                  <button
                    type="button"
                    onClick={() => onInsertIntoTree(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 cursor-pointer"
                  >
                    <GitBranch size={12} aria-hidden="true" />
                    <span>Adicionar à Árvore</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal Criar / Editar Template */}
      {showModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? "Editar Template de Habilidade" : "Novo Template de Habilidade"}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSave}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-dominant-border bg-secondary-card p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-dominant-border pb-3">
              <h3 className="text-sm font-bold text-secondary-pure">
                {editingId ? "Editar Habilidade Reutilizável" : "Nova Habilidade Reutilizável"}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Fechar modal"
                className="rounded p-1 text-secondary-muted hover:text-secondary-pure cursor-pointer"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-secondary-offwhite">Nome</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Golpe Sísmico"
                  className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-secondary-pure focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-secondary-offwhite">
                  Descrição
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Efeito narrativo e contexto da habilidade..."
                  className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-secondary-pure focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block font-semibold text-secondary-offwhite">
                    Categoria
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AbilityTemplateCategory)}
                    className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-secondary-pure"
                  >
                    {ABILITY_TEMPLATE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-secondary-offwhite">
                    Ativação
                  </label>
                  <select
                    value={activationType}
                    onChange={(e) => setActivationType(e.target.value as SkillActivationType)}
                    className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-secondary-pure"
                  >
                    {SKILL_ACTIVATION_TYPES.map((act) => (
                      <option key={act} value={act}>
                        {ACTIVATION_LABELS[act]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activationType !== "passive" && (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-dominant-border bg-dominant-deep/60 p-2.5">
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Custo de Mana
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={manaCost}
                      onChange={(e) => setManaCost(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Ações (1-3)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={actionCost}
                      onChange={(e) => setActionCost(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Usos por Descanso
                    </label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Ilimitado"
                      value={usesPerRest}
                      onChange={(e) => setUsesPerRest(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Descanso
                    </label>
                    <select
                      value={restType}
                      onChange={(e) => setRestType(e.target.value as SkillRestType)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    >
                      {SKILL_REST_TYPES.map((rt) => (
                        <option key={rt} value={rt}>
                          {rt === "short" ? "Curto" : rt === "long" ? "Longo" : "Cena"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Expressão de Ataque
                    </label>
                    <input
                      type="text"
                      aria-label="Expressão de ataque"
                      placeholder="Ex: 1d20+@forca"
                      value={attackExpression}
                      onChange={(e) => setAttackExpression(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Expressão de Dano
                    </label>
                    <input
                      type="text"
                      aria-label="Expressão de dano"
                      placeholder="Ex: 2d6+@forca"
                      value={damageExpression}
                      onChange={(e) => setDamageExpression(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Tipo de Dano
                    </label>
                    <input
                      type="text"
                      aria-label="Tipo de dano"
                      placeholder="Ex: cortante, fogo, arcano"
                      value={damageType}
                      onChange={(e) => setDamageType(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] text-secondary-muted">
                      Rolagem Extra (opcional)
                    </label>
                    <input
                      type="text"
                      aria-label="Expressão de rolagem"
                      placeholder="Ex: +2d6"
                      value={rollExpression}
                      onChange={(e) => setRollExpression(e.target.value)}
                      className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-secondary-offwhite">Ícone</label>
                <SkillTreeIconPicker value={icon} onChange={setIcon} />
              </div>

              <EffectBuilder effects={effects} onChange={setEffects} />

              <div>
                <label className="mb-1 block font-semibold text-secondary-offwhite">
                  Tags (separadas por vírgula)
                </label>
                <input
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="combate, fogo, área"
                  className="w-full rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-secondary-pure"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-dominant-border pt-3">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-secondary-border bg-dominant-deep px-3 py-1.5 text-xs font-semibold text-secondary-pure cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving || !name.trim()}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? "Salvando..." : editingId ? "Salvar Alterações" : "Criar Habilidade"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
