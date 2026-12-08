"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  GitBranch,
  LayoutGrid,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { Spinner } from "@/components/ui";
import {
  applyLayout,
  computeNodeStates,
  detectCycle,
  validateTreeIntegrity,
} from "@/lib/skill-tree/engine";
import {
  SKILL_ACTIVATION_TYPES,
  SKILL_NODE_TYPES,
  SKILL_PREREQUISITE_MODES,
  SKILL_REST_TYPES,
  SKILL_TREE_LAYOUT_MODES,
  type AbilityTemplateDTO,
  type CharacterSkillAllocationDTO,
  type ClassSkillTreeDTO,
  type SkillActivationType,
  type SkillNodeType,
  type SkillPrerequisiteMode,
  type SkillRestType,
  type SkillTreeEdgeDTO,
  type SkillTreeLayoutMode,
  type SkillTreeNodeDTO,
} from "@/lib/skill-tree/types";
import type { RpgClass } from "@/types";
import { EffectBuilder } from "./EffectBuilder";
import { SkillTreeCanvas } from "./SkillTreeCanvas";
import { SkillTreeIcon, SkillTreeIconPicker } from "./SkillTreeIcons";

export interface SkillTreeStudioEditorProps {
  initialClassId?: string | null;
  campaignId?: string | null;
  basePath?: string;
  pendingTemplate?: AbilityTemplateDTO | null;
  onConsumedPendingTemplate?: () => void;
}

const BRANCH_COLOR_SWATCHES = [
  "#8b5cf6",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#06b6d4",
  "#3b82f6",
  "#ec4899",
  "#64748b",
] as const;

const NODE_TYPE_LABELS: Record<SkillNodeType, string> = {
  root: "Raiz (Origem)",
  minor: "Menor",
  notable: "Notável",
  keystone: "Keystone (Marco)",
};

function makeSlug(base: string, existingSlugs: Set<string>): string {
  const clean =
    base
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "node";
  let candidate = clean;
  let counter = 2;
  while (existingSlugs.has(candidate)) {
    candidate = `${clean}_${counter}`;
    counter++;
  }
  return candidate;
}

export function SkillTreeStudioEditor({
  initialClassId = null,
  campaignId = null,
  basePath = "/api/content",
  pendingTemplate = null,
  onConsumedPendingTemplate,
}: SkillTreeStudioEditorProps) {
  const [classes, setClasses] = useState<RpgClass[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>(initialClassId ?? "");
  const [isLoadingClasses, setIsLoadingClasses] = useState(true);
  const [isLoadingTree, setIsLoadingTree] = useState(false);

  // Estado editável da árvore
  const [treeId, setTreeId] = useState<string>("draft-tree");
  const [treeName, setTreeName] = useState<string>("");
  const [treeDescription, setTreeDescription] = useState<string>("");
  const [layoutMode, setLayoutMode] = useState<SkillTreeLayoutMode>("radial");
  const [pointsPerLevel, setPointsPerLevel] = useState<number>(1);
  const [nodes, setNodes] = useState<SkillTreeNodeDTO[]>([]);
  const [edges, setEdges] = useState<SkillTreeEdgeDTO[]>([]);

  // Seleção e UI
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showIntegrityDetails, setShowIntegrityDetails] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [compileMode, setCompileMode] = useState<"hybrid" | "benefits_only" | "template">("hybrid");
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  // Popover "Do Catálogo"
  const [showCatalogPicker, setShowCatalogPicker] = useState(false);
  const [catalogTemplates, setCatalogTemplates] = useState<AbilityTemplateDTO[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);

  // Modo Simulador ("Testar como Jogador")
  const [isSimulating, setIsSimulating] = useState(false);
  const [simLevel, setSimLevel] = useState(5);
  const [simRanks, setSimRanks] = useState<Record<string, number>>({});

  // Sincroniza initialClassId vindo do botão "Árvore" nos cards de classe
  useEffect(() => {
    if (initialClassId) {
      setSelectedClassId(initialClassId);
    }
  }, [initialClassId]);

  // Carrega lista de classes disponíveis
  useEffect(() => {
    let cancelled = false;
    async function loadClasses() {
      setIsLoadingClasses(true);
      try {
        const res = await fetch("/api/classes", { credentials: "include" });
        const json = await res.json();
        if (cancelled) return;
        if (res.ok && json.success && Array.isArray(json.data)) {
          const list = json.data as RpgClass[];
          setClasses(list);
          setSelectedClassId((prev) => {
            if (prev && list.some((c) => c.id === prev)) return prev;
            if (initialClassId && list.some((c) => c.id === initialClassId)) return initialClassId;
            return list[0]?.id ?? "";
          });
        }
      } catch {
        if (!cancelled) setFeedback({ text: "Erro ao carregar classes.", isError: true });
      } finally {
        if (!cancelled) setIsLoadingClasses(false);
      }
    }
    void loadClasses();
    return () => {
      cancelled = true;
    };
  }, [initialClassId]);

  const hydrateTree = useCallback((tree: ClassSkillTreeDTO) => {
    setTreeId(tree.id);
    setTreeName(tree.name);
    setTreeDescription(tree.description ?? "");
    setLayoutMode(tree.layoutMode || "radial");
    setPointsPerLevel(tree.pointsPerLevel ?? 1);
    setNodes(tree.nodes ?? []);
    setEdges(tree.edges ?? []);
    setSelectedNodeId(tree.nodes[0]?.id ?? null);
    setSelectedNodeIds(tree.nodes[0] ? [tree.nodes[0].id] : []);
    setSelectedEdgeId(null);
    setSimRanks({});
  }, []);

  // Carrega a árvore da classe selecionada
  const loadClassTree = useCallback(
    async (classId: string) => {
      if (!classId) return;
      setIsLoadingTree(true);
      setFeedback(null);
      try {
        const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : "";
        const res = await fetch(`/api/classes/${classId}/skill-tree${qs}`, {
          credentials: "include",
        });
        const json = await res.json();
        if (!res.ok || !json.success || !json.data) {
          setFeedback({ text: json.error || "Erro ao carregar árvore da classe.", isError: true });
          return;
        }
        hydrateTree(json.data as ClassSkillTreeDTO);
      } catch {
        setFeedback({ text: "Erro de conexão ao carregar árvore da classe.", isError: true });
      } finally {
        setIsLoadingTree(false);
      }
    },
    [campaignId, hydrateTree],
  );

  useEffect(() => {
    if (selectedClassId) {
      void loadClassTree(selectedClassId);
    }
  }, [selectedClassId, loadClassTree]);

  // Insere nó a partir de um template reutilizável
  const insertNodeFromTemplate = useCallback(
    (tpl: AbilityTemplateDTO, pos?: { x: number; y: number }) => {
      const existingSlugs = new Set(nodes.map((n) => n.slug));
      const slug = makeSlug(tpl.name, existingSlugs);
      const anchor = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];
      const newId = `temp-${slug}-${Date.now()}`;
      const newNode: SkillTreeNodeDTO = {
        id: newId,
        treeId,
        templateId: tpl.id,
        slug,
        name: tpl.name,
        description: tpl.description ?? null,
        icon: tpl.icon || "Sparkles",
        nodeType: "notable",
        branchName: anchor?.branchName || "Especialização",
        branchColor: anchor?.branchColor || "#8b5cf6",
        x: pos ? pos.x : (anchor?.x ?? 0) + 140,
        y: pos ? pos.y : (anchor?.y ?? 0) + 80,
        tier: Math.min(5, (anchor?.tier ?? 1) + 1),
        minLevel: Math.max(1, (anchor?.minLevel ?? 1) + 1),
        pointCost: 1,
        maxRank: 1,
        exclusiveGroup: null,
        prerequisiteMode: "any",
        activationType: tpl.activationType || "passive",
        resourceConfig: tpl.resourceConfig ?? {},
        effects: Array.isArray(tpl.effects) ? tpl.effects : [],
      };

      setNodes((prev) => [...prev, newNode]);
      if (anchor) {
        setEdges((prev) => [
          ...prev,
          {
            id: `edge-${anchor.id}-${newId}`,
            treeId,
            sourceNodeId: anchor.id,
            targetNodeId: newId,
          },
        ]);
      }
      setSelectedNodeId(newId);
      setSelectedNodeIds([newId]);
      setFeedback({ text: `Habilidade "${tpl.name}" adicionada à árvore.` });
    },
    [nodes, selectedNodeId, treeId],
  );

  // Consome template pendente vindo da sub-aba "Catálogo de Habilidades"
  useEffect(() => {
    if (pendingTemplate && !isLoadingTree && nodes.length > 0) {
      insertNodeFromTemplate(pendingTemplate);
      onConsumedPendingTemplate?.();
    }
  }, [pendingTemplate, isLoadingTree, nodes.length, insertNodeFromTemplate, onConsumedPendingTemplate]);

  const handleAddBlankNode = (pos?: { x: number; y: number }) => {
    const existingSlugs = new Set(nodes.map((n) => n.slug));
    const slug = makeSlug(`habilidade_${nodes.length + 1}`, existingSlugs);
    const anchor = nodes.find((n) => n.id === selectedNodeId) ?? nodes[0];
    const newId = `temp-${slug}-${Date.now()}`;

    const newNode: SkillTreeNodeDTO = {
      id: newId,
      treeId,
      templateId: null,
      slug,
      name: `Nova Habilidade ${nodes.length + 1}`,
      description: "",
      icon: "Sparkles",
      nodeType: nodes.length === 0 ? "root" : "minor",
      branchName: anchor?.branchName || "Geral",
      branchColor: anchor?.branchColor || "#8b5cf6",
      x: pos ? pos.x : (anchor?.x ?? 0) + 140,
      y: pos ? pos.y : (anchor?.y ?? 0) + 60,
      tier: anchor ? Math.min(6, anchor.tier + 1) : 1,
      minLevel: anchor ? Math.max(1, anchor.minLevel + 1) : 1,
      pointCost: nodes.length === 0 ? 0 : 1,
      maxRank: 1,
      exclusiveGroup: null,
      prerequisiteMode: "any",
      activationType: "passive",
      resourceConfig: {},
      effects: [],
    };

    setNodes((prev) => [...prev, newNode]);
    if (anchor) {
      setEdges((prev) => [
        ...prev,
        {
          id: `edge-${anchor.id}-${newId}`,
          treeId,
          sourceNodeId: anchor.id,
          targetNodeId: newId,
        },
      ]);
    }
    setSelectedNodeId(newId);
    setSelectedNodeIds([newId]);
  };

  const handleSelectNode = (nodeId: string, opts?: { shiftKey?: boolean }) => {
    setSelectedEdgeId(null);
    if (opts?.shiftKey && !isSimulating) {
      setSelectedNodeIds((prev) =>
        prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId],
      );
      setSelectedNodeId(nodeId);
      return;
    }
    setSelectedNodeId(nodeId);
    setSelectedNodeIds([nodeId]);
  };

  const handleMoveNode = useCallback((nodeId: string, x: number, y: number) => {
    setNodes((prev) => prev.map((n) => (n.id === nodeId ? { ...n, x, y } : n)));
  }, []);

  const handleConnectNodes = useCallback(
    (sourceNodeId: string, targetNodeId: string) => {
      if (sourceNodeId === targetNodeId) return;
      if (edges.some((e) => e.sourceNodeId === sourceNodeId && e.targetNodeId === targetNodeId)) {
        return;
      }

      const candidateEdges = [
        ...edges,
        { id: `edge-${sourceNodeId}-${targetNodeId}-${Date.now()}`, treeId, sourceNodeId, targetNodeId },
      ];
      const cycle = detectCycle(nodes, candidateEdges);
      if (cycle.hasCycle) {
        setFeedback({
          text: "Conexão recusada: esta ligação criaria um ciclo na árvore.",
          isError: true,
        });
        return;
      }

      setEdges(candidateEdges);
      setFeedback(null);
    },
    [edges, nodes, treeId],
  );

  const handleDeleteEdge = (edgeId: string) => {
    setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    setSelectedEdgeId(null);
  };

  const handleMakeExclusiveGroup = () => {
    if (selectedNodeIds.length < 2) return;
    const groupName = `escolha_${Date.now().toString(36).slice(-4)}`;
    const targetSet = new Set(selectedNodeIds);
    setNodes((prev) =>
      prev.map((n) => (targetSet.has(n.id) ? { ...n, exclusiveGroup: groupName } : n)),
    );
    setFeedback({
      text: `${selectedNodeIds.length} nós agrupados em escolha mutuamente exclusiva ("${groupName}").`,
    });
  };

  const handleAutoLayout = () => {
    const modeToUse = layoutMode === "vertical" ? "vertical" : "radial";
    setNodes((prev) => applyLayout(prev, edges, modeToUse));
    setFeedback({
      text: `Árvore auto-organizada no layout ${modeToUse === "radial" ? "Constelação Radial" : "Vertical"}.`,
    });
  };

  const handleGenerateFromBenefits = async () => {
    if (!selectedClassId) return;
    setIsGenerating(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/classes/${selectedClassId}/skill-tree/generate-from-benefits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          mode: compileMode,
          layoutMode: layoutMode === "vertical" ? "vertical" : "radial",
          campaignId: campaignId ?? null,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        setFeedback({ text: json.error || "Erro ao gerar árvore da classe.", isError: true });
        return;
      }
      hydrateTree(json.data as ClassSkillTreeDTO);
      setFeedback({ text: "Árvore regenerada com sucesso!" });
    } catch {
      setFeedback({ text: "Erro de conexão ao regenerar árvore.", isError: true });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleOpenCatalogPicker = async () => {
    setShowCatalogPicker(true);
    setIsLoadingCatalog(true);
    try {
      const qs = campaignId ? "?includeGlobal=true" : "";
      const res = await fetch(`${basePath}/ability-templates${qs}`, { credentials: "include" });
      const json = await res.json();
      if (res.ok && json.success && Array.isArray(json.data)) {
        setCatalogTemplates(json.data as AbilityTemplateDTO[]);
      }
    } catch {
      setCatalogTemplates([]);
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  const handleUpdateSelectedNode = (patch: Partial<SkillTreeNodeDTO>) => {
    if (!selectedNodeId) return;
    setNodes((prev) => prev.map((n) => (n.id === selectedNodeId ? { ...n, ...patch } : n)));
  };

  const handleDeleteSelectedNode = () => {
    if (!selectedNodeId) return;
    const node = nodes.find((n) => n.id === selectedNodeId);
    if (!node) return;
    const rootsCount = nodes.filter((n) => n.nodeType === "root").length;
    if (node.nodeType === "root" && rootsCount <= 1) {
      setFeedback({
        text: "A árvore precisa de pelo menos 1 nó Raiz. Crie outra raiz antes de remover esta.",
        isError: true,
      });
      return;
    }
    setNodes((prev) => prev.filter((n) => n.id !== selectedNodeId));
    setEdges((prev) =>
      prev.filter((e) => e.sourceNodeId !== selectedNodeId && e.targetNodeId !== selectedNodeId),
    );
    setSelectedNodeId(null);
    setSelectedNodeIds([]);
  };

  const integrity = useMemo(
    () => validateTreeIntegrity(nodes, edges, { pointsPerLevel }),
    [nodes, edges, pointsPerLevel],
  );

  const handleSaveTree = async () => {
    if (!selectedClassId) return;
    if (!integrity.valid) {
      setShowIntegrityDetails(true);
      setFeedback({
        text: integrity.errors[0] || "Corrija os erros de integridade antes de salvar.",
        isError: true,
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const idToSlug = new Map(nodes.map((n) => [n.id, n.slug]));
      const payload = {
        classId: selectedClassId,
        campaignId: campaignId ?? null,
        name: treeName.trim() || "Árvore de Classe",
        description: treeDescription.trim() || null,
        layoutMode,
        pointsPerLevel,
        isPublished: true,
        nodes: nodes.map((n) => ({
          templateId: n.templateId ?? null,
          slug: n.slug,
          name: n.name,
          description: n.description ?? null,
          icon: n.icon || "Sparkles",
          nodeType: n.nodeType,
          branchName: n.branchName ?? null,
          branchColor: n.branchColor || "#8b5cf6",
          x: n.x,
          y: n.y,
          tier: n.tier,
          minLevel: n.minLevel,
          pointCost: n.pointCost,
          maxRank: n.maxRank,
          exclusiveGroup: n.exclusiveGroup?.trim() || null,
          prerequisiteMode: n.prerequisiteMode,
          activationType: n.activationType,
          resourceConfig: n.resourceConfig ?? {},
          effects: n.effects ?? [],
        })),
        edges: edges
          .map((e) => ({
            sourceSlug: idToSlug.get(e.sourceNodeId),
            targetSlug: idToSlug.get(e.targetNodeId),
          }))
          .filter((e): e is { sourceSlug: string; targetSlug: string } =>
            Boolean(e.sourceSlug && e.targetSlug),
          ),
      };

      const res = await fetch(`/api/classes/${selectedClassId}/skill-tree`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success || !json.data) {
        setFeedback({ text: json.error || "Erro ao salvar árvore.", isError: true });
        return;
      }
      hydrateTree(json.data as ClassSkillTreeDTO);
      setFeedback({ text: "Árvore de Habilidades salva e publicada com sucesso!" });
    } catch {
      setFeedback({ text: "Erro de conexão ao salvar árvore.", isError: true });
    } finally {
      setIsSaving(false);
    }
  };

  // Simulador "Testar como Jogador"
  const simAllocations: CharacterSkillAllocationDTO[] = useMemo(
    () =>
      Object.entries(simRanks)
        .filter(([, rank]) => rank > 0)
        .map(([nodeId, rank]) => ({ nodeId, rank })),
    [simRanks],
  );

  const simSnapshot = useMemo(() => {
    if (!isSimulating) return null;
    return computeNodeStates({
      nodes,
      edges,
      level: simLevel,
      treeConfig: { pointsPerLevel },
      committedAllocations: [],
      draftAllocations: simAllocations,
    });
  }, [isSimulating, nodes, edges, simLevel, pointsPerLevel, simAllocations]);

  const handleSimulateNodeClick = (nodeId: string) => {
    if (!simSnapshot) return;
    const node = nodes.find((n) => n.id === nodeId);
    const st = simSnapshot.nodeStates[nodeId];
    if (!node || !st || st.state === "sealed_permanent" || st.state === "locked") return;

    setSimRanks((prev) => {
      const curr = prev[nodeId] ?? 0;
      if (curr > 0) {
        if (curr < node.maxRank && simSnapshot.remainingPoints >= node.pointCost) {
          return { ...prev, [nodeId]: curr + 1 };
        }
        const next = { ...prev };
        delete next[nodeId];
        return next;
      }
      if (st.state === "available" && simSnapshot.remainingPoints >= node.pointCost) {
        return { ...prev, [nodeId]: 1 };
      }
      return prev;
    });
  };

  const existingExclusiveGroups = useMemo(() => {
    const set = new Set<string>();
    for (const n of nodes) {
      if (n.exclusiveGroup?.trim()) set.add(n.exclusiveGroup.trim());
    }
    return Array.from(set);
  }, [nodes]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  if (isLoadingClasses) {
    return (
      <div className="flex min-h-[300px] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div
      data-testid="skill-tree-studio"
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex h-[100dvh] flex-col gap-2 overflow-hidden bg-dominant-deep p-2 sm:p-4"
          : "flex flex-col gap-3"
      }
    >
      {/* Toolbar Superior do Estúdio (responsiva com scroll horizontal suave no mobile) */}
      <div className="flex shrink-0 flex-col gap-2 rounded-xl border border-dominant-border bg-secondary-card p-2.5 sm:p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <GitBranch size={15} className="text-accent shrink-0" aria-hidden="true" />
            <select
              aria-label="Selecionar classe da árvore"
              data-testid="studio-class-select"
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(e.target.value)}
              className="rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs font-bold text-secondary-pure focus:border-accent focus:outline-none"
            >
              {classes.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.name}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-1 text-[11px] text-secondary-muted">
            <span>Pts/Nível:</span>
            <input
              type="number"
              min={0}
              max={10}
              aria-label="Pontos por nível"
              value={pointsPerLevel}
              onChange={(e) => setPointsPerLevel(Math.max(0, Number(e.target.value) || 0))}
              className="w-12 rounded-md border border-secondary-border bg-dominant-deep px-1.5 py-1 text-center text-xs font-bold text-secondary-pure tabular-nums"
            />
          </label>

          <select
            aria-label="Modo de layout da árvore"
            value={layoutMode}
            onChange={(e) => setLayoutMode(e.target.value as SkillTreeLayoutMode)}
            className="rounded-lg border border-secondary-border bg-dominant-deep px-2 py-1 text-xs text-secondary-pure"
          >
            {SKILL_TREE_LAYOUT_MODES.map((m) => (
              <option key={m} value={m}>
                {m === "radial" ? "Constelação Radial" : m === "vertical" ? "Vertical" : "Livre"}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-wrap lg:overflow-visible lg:pb-0">
          {!isSimulating && (
            <>
              <button
                type="button"
                data-testid="studio-add-node-btn"
                onClick={() => handleAddBlankNode()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent cursor-pointer"
              >
                <Plus size={13} aria-hidden="true" />
                <span>Novo Nó</span>
              </button>

              <button
                type="button"
                data-testid="studio-catalog-btn"
                onClick={() => void handleOpenCatalogPicker()}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent cursor-pointer"
              >
                <BookOpen size={13} aria-hidden="true" />
                <span>Do Catálogo</span>
              </button>

              <button
                type="button"
                data-testid="studio-make-exclusive-btn"
                disabled={selectedNodeIds.length < 2}
                onClick={handleMakeExclusiveGroup}
                title="Selecione 2+ nós com Shift+Click para torná-los mutuamente exclusivos"
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/50 bg-amber-950/40 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-900/50 disabled:opacity-40 cursor-pointer"
              >
                <ShieldAlert size={13} aria-hidden="true" />
                <span>Tornar Exclusivos (OU)</span>
              </button>

              <button
                type="button"
                data-testid="studio-auto-layout-btn"
                onClick={handleAutoLayout}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-xs font-semibold text-secondary-pure hover:border-accent cursor-pointer"
              >
                <LayoutGrid size={13} aria-hidden="true" />
                <span>Auto-Organizar</span>
              </button>

              <div className="inline-flex shrink-0 items-center overflow-hidden rounded-lg border border-secondary-border bg-dominant-deep">
                <select
                  aria-label="Modo de compilação da árvore"
                  data-testid="studio-compile-mode-select"
                  value={compileMode}
                  onChange={(e) =>
                    setCompileMode(e.target.value as "hybrid" | "benefits_only" | "template")
                  }
                  className="bg-dominant-deep px-2 py-1.5 text-[11px] font-medium text-secondary-offwhite focus:outline-none"
                >
                  <option value="hybrid">Compilar dos Níveis (Híbrido)</option>
                  <option value="benefits_only">Somente Níveis da Classe</option>
                  <option value="template">Template Padrão</option>
                </select>
                <button
                  type="button"
                  data-testid="studio-generate-btn"
                  disabled={isGenerating || !selectedClassId}
                  onClick={() => void handleGenerateFromBenefits()}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-l border-secondary-border bg-secondary-card px-2.5 py-1.5 text-xs font-semibold text-secondary-pure hover:text-accent-hover disabled:opacity-50 cursor-pointer"
                >
                  <Wand2 size={13} aria-hidden="true" />
                  <span>{isGenerating ? "Gerando..." : "Gerar dos Níveis"}</span>
                </button>
              </div>
            </>
          )}

          {/* Toggle Simulador "Testar como Jogador" */}
          <button
            type="button"
            data-testid="studio-simulate-toggle"
            aria-pressed={isSimulating}
            onClick={() => {
              setIsSimulating((prev) => !prev);
              setSimRanks({});
            }}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              isSimulating
                ? "border-amber-400 bg-amber-500/20 text-amber-200"
                : "border-secondary-border bg-dominant-deep text-secondary-pure hover:border-accent"
            }`}
          >
            <Play size={12} aria-hidden="true" />
            <span>{isSimulating ? "Sair da Simulação" : "Testar como Jogador"}</span>
          </button>

          {/* Badge Validador de Integridade */}
          <button
            type="button"
            data-testid="studio-integrity-badge"
            onClick={() => setShowIntegrityDetails((prev) => !prev)}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              !integrity.valid
                ? "border-rose-600/70 bg-rose-950/60 text-rose-200"
                : integrity.warnings.length > 0
                  ? "border-amber-600/70 bg-amber-950/50 text-amber-200"
                  : "border-emerald-700/60 bg-emerald-950/50 text-emerald-300"
            }`}
          >
            {integrity.valid && integrity.warnings.length === 0 ? (
              <>
                <CheckCircle2 size={13} aria-hidden="true" />
                <span>Válida</span>
              </>
            ) : (
              <>
                <AlertTriangle size={13} aria-hidden="true" />
                <span>
                  {integrity.errors.length > 0
                    ? `${integrity.errors.length} erro(s)`
                    : `${integrity.warnings.length} aviso(s)`}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="studio-save-btn"
            disabled={isSaving || !selectedClassId}
            onClick={() => void handleSaveTree()}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-accent px-3.5 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Save size={13} aria-hidden="true" />
            <span>{isSaving ? "Salvando..." : "Salvar Árvore"}</span>
          </button>
        </div>
      </div>

      {/* Painel expansível de Integridade */}
      {showIntegrityDetails && (integrity.errors.length > 0 || integrity.warnings.length > 0) && (
        <div className="rounded-xl border border-amber-500/40 bg-secondary-card p-3 text-xs space-y-1.5">
          {integrity.errors.map((err, i) => (
            <p key={`err-${i}`} className="text-rose-300 font-semibold">
              • Erro: {err}
            </p>
          ))}
          {integrity.warnings.map((warn, i) => (
            <p key={`warn-${i}`} className="text-amber-300">
              • Aviso: {warn}
            </p>
          ))}
        </div>
      )}

      {/* Barra do Simulador (Nível 1-20) */}
      {isSimulating && simSnapshot && (
        <div
          data-testid="studio-simulator-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/60 bg-amber-950/35 px-3 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-amber-200">Simulador do Jogador</span>
            <label className="inline-flex items-center gap-2 text-amber-100">
              <span>Nível {simLevel}</span>
              <input
                type="range"
                min={1}
                max={20}
                value={simLevel}
                data-testid="studio-simulate-level"
                aria-label="Simular nível do personagem"
                onChange={(e) => setSimLevel(Number(e.target.value))}
                className="w-32 accent-amber-400 cursor-pointer"
              />
            </label>
            <span
              data-testid="studio-simulate-points"
              className="rounded border border-amber-500/40 bg-dominant-deep px-2 py-0.5 font-bold tabular-nums text-amber-200"
            >
              {simSnapshot.remainingPoints} / {simSnapshot.totalPoints} pts
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSimRanks({})}
            className="inline-flex items-center gap-1 rounded-lg border border-secondary-border bg-dominant-deep px-2.5 py-1 text-xs font-semibold text-secondary-pure cursor-pointer"
          >
            <RotateCcw size={12} aria-hidden="true" />
            <span>Limpar Simulação</span>
          </button>
        </div>
      )}

      {/* Feedback */}
      {feedback && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${
            feedback.isError
              ? "border-rose-700/60 bg-rose-950/50 text-rose-200"
              : "border-emerald-700/60 bg-emerald-950/50 text-emerald-200"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Fechar aviso"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {isLoadingTree ? (
        <div className="flex min-h-[380px] items-center justify-center rounded-xl border border-dominant-border bg-secondary-card/40">
          <Spinner size="md" />
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 gap-3 ${
            isSimulating ? "" : "lg:grid-cols-[1fr_340px]"
          }`}
        >
          <SkillTreeCanvas
            nodes={nodes}
            edges={edges}
            layoutMode={layoutMode}
            mode={isSimulating ? "player" : "editor"}
            nodeStates={simSnapshot?.nodeStates}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            selectedEdgeId={selectedEdgeId}
            onSelectNode={handleSelectNode}
            onNodeAction={isSimulating ? handleSimulateNodeClick : undefined}
            onSelectEdge={setSelectedEdgeId}
            onDeleteEdge={handleDeleteEdge}
            onMoveNode={isSimulating ? undefined : handleMoveNode}
            onConnectNodes={isSimulating ? undefined : handleConnectNodes}
            onCanvasDoubleClick={isSimulating ? undefined : handleAddBlankNode}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
            minHeightClass="h-[540px]"
          />

          {/* Inspector Lateral do Nó no Modo Editor */}
          {!isSimulating && (
            <div
              data-testid="studio-node-inspector"
              className="max-h-[600px] overflow-y-auto rounded-xl border border-dominant-border bg-secondary-card p-3.5 text-xs space-y-3"
            >
              {selectedNode ? (
                <>
                  <div className="flex items-center justify-between gap-2 border-b border-dominant-border pb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SkillTreeIcon name={selectedNode.icon} size={16} className="text-accent shrink-0" />
                      <h4 className="truncate font-bold text-secondary-pure">Editar Nó</h4>
                    </div>
                    <button
                      type="button"
                      data-testid="studio-delete-node-btn"
                      onClick={handleDeleteSelectedNode}
                      title="Remover nó"
                      aria-label="Remover nó selecionado"
                      className="inline-flex items-center gap-1 rounded border border-rose-800/60 bg-rose-950/40 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-900/60 cursor-pointer"
                    >
                      <Trash2 size={11} aria-hidden="true" />
                      <span>Remover</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <div>
                      <label className="mb-0.5 block font-semibold text-secondary-muted">
                        Nome do Nó
                      </label>
                      <input
                        type="text"
                        aria-label="Nome do nó"
                        value={selectedNode.name}
                        onChange={(e) => handleUpdateSelectedNode({ name: e.target.value })}
                        className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-secondary-pure focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-0.5 block font-semibold text-secondary-muted">
                        Descrição
                      </label>
                      <textarea
                        rows={2}
                        aria-label="Descrição do nó"
                        value={selectedNode.description ?? ""}
                        onChange={(e) => handleUpdateSelectedNode({ description: e.target.value })}
                        className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2.5 py-1.5 text-secondary-pure focus:border-accent focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block font-semibold text-secondary-muted">
                          Tipo de Nó
                        </label>
                        <select
                          aria-label="Tipo do nó"
                          value={selectedNode.nodeType}
                          onChange={(e) => {
                            const nextType = e.target.value as SkillNodeType;
                            handleUpdateSelectedNode({
                              nodeType: nextType,
                              pointCost: nextType === "root" ? 0 : Math.max(1, selectedNode.pointCost),
                            });
                          }}
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                        >
                          {SKILL_NODE_TYPES.map((nt) => (
                            <option key={nt} value={nt}>
                              {NODE_TYPE_LABELS[nt]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-0.5 block font-semibold text-secondary-muted">
                          Caminho (Ramo)
                        </label>
                        <input
                          type="text"
                          aria-label="Caminho do nó"
                          value={selectedNode.branchName ?? ""}
                          onChange={(e) => handleUpdateSelectedNode({ branchName: e.target.value })}
                          placeholder="Ex: Vanguarda"
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                        />
                      </div>
                    </div>

                    {/* Swatches de cor do ramo */}
                    <div>
                      <span className="mb-1 block font-semibold text-secondary-muted">
                        Cor do Caminho
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {BRANCH_COLOR_SWATCHES.map((color) => (
                          <button
                            key={color}
                            type="button"
                            aria-label={`Cor ${color}`}
                            onClick={() => handleUpdateSelectedNode({ branchColor: color })}
                            className={`h-5 w-5 rounded-full border-2 transition-transform cursor-pointer ${
                              selectedNode.branchColor === color
                                ? "scale-110 border-white"
                                : "border-transparent"
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      <div>
                        <label className="mb-0.5 block text-[10px] text-secondary-muted">
                          Nível Mín.
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          aria-label="Nível mínimo"
                          value={selectedNode.minLevel}
                          onChange={(e) =>
                            handleUpdateSelectedNode({
                              minLevel: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-secondary-muted">
                          Custo (pts)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={10}
                          aria-label="Custo em pontos"
                          value={selectedNode.pointCost}
                          onChange={(e) =>
                            handleUpdateSelectedNode({
                              pointCost: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="mb-0.5 block text-[10px] text-secondary-muted">
                          Rank Máx.
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5}
                          aria-label="Rank máximo"
                          value={selectedNode.maxRank}
                          onChange={(e) =>
                            handleUpdateSelectedNode({
                              maxRank: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-secondary-muted">
                          Grupo Exclusivo (OU)
                        </label>
                        <input
                          type="text"
                          list="exclusive-groups-suggestions"
                          aria-label="Grupo exclusivo"
                          value={selectedNode.exclusiveGroup ?? ""}
                          onChange={(e) =>
                            handleUpdateSelectedNode({
                              exclusiveGroup: e.target.value.trim() || null,
                            })
                          }
                          placeholder="Ex: path_tier_1"
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                        />
                        <datalist id="exclusive-groups-suggestions">
                          {existingExclusiveGroups.map((g) => (
                            <option key={g} value={g} />
                          ))}
                        </datalist>
                      </div>

                      <div>
                        <label className="mb-0.5 block text-[10px] font-semibold text-secondary-muted">
                          Pré-requisitos
                        </label>
                        <select
                          aria-label="Modo de pré-requisitos"
                          value={selectedNode.prerequisiteMode}
                          onChange={(e) =>
                            handleUpdateSelectedNode({
                              prerequisiteMode: e.target.value as SkillPrerequisiteMode,
                            })
                          }
                          className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                        >
                          {SKILL_PREREQUISITE_MODES.map((pm) => (
                            <option key={pm} value={pm}>
                              {pm === "any" ? "Qualquer pai (OU)" : "Todos os pais (E)"}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Ativação e Recursos */}
                    <div className="space-y-1.5 rounded-lg border border-dominant-border bg-dominant-deep/50 p-2">
                      <label className="block text-[10px] font-semibold text-secondary-muted">
                        Tipo de Ativação
                      </label>
                      <select
                        aria-label="Tipo de ativação do nó"
                        value={selectedNode.activationType}
                        onChange={(e) =>
                          handleUpdateSelectedNode({
                            activationType: e.target.value as SkillActivationType,
                          })
                        }
                        className="w-full rounded-md border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                      >
                        {SKILL_ACTIVATION_TYPES.map((act) => (
                          <option key={act} value={act}>
                            {act === "passive"
                              ? "Passiva"
                              : act === "active"
                                ? "Ativa"
                                : "Reação"}
                          </option>
                        ))}
                      </select>

                      {selectedNode.activationType !== "passive" && (
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <div>
                            <label className="mb-0.5 block text-[10px] text-secondary-muted">
                              Custo de Mana
                            </label>
                            <input
                              type="number"
                              min={0}
                              aria-label="Custo de Mana do nó"
                              placeholder="Mana"
                              value={selectedNode.resourceConfig?.manaCost ?? 0}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    manaCost: Math.max(0, Number(e.target.value) || 0),
                                  },
                                })
                              }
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
                              aria-label="Custo de ações do nó"
                              placeholder="Ações"
                              value={selectedNode.resourceConfig?.actionCost ?? 1}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    actionCost: Math.max(0, Math.min(3, Number(e.target.value) || 0)),
                                  },
                                })
                              }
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
                              aria-label="Usos por descanso"
                              placeholder="Ilimitado"
                              value={selectedNode.resourceConfig?.usesPerRest ?? ""}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    usesPerRest: e.target.value
                                      ? Math.max(1, Number(e.target.value) || 1)
                                      : undefined,
                                  },
                                })
                              }
                              className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] text-secondary-muted">
                              Tipo de Descanso
                            </label>
                            <select
                              aria-label="Tipo de descanso"
                              value={selectedNode.resourceConfig?.restType ?? "short"}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    restType: e.target.value as SkillRestType,
                                  },
                                })
                              }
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
                              aria-label="Expressão de ataque do nó"
                              placeholder="Ex: 1d20+@forca"
                              value={selectedNode.resourceConfig?.attackExpression ?? ""}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    attackExpression: e.target.value || undefined,
                                  },
                                })
                              }
                              className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] text-secondary-muted">
                              Expressão de Dano
                            </label>
                            <input
                              type="text"
                              aria-label="Expressão de dano do nó"
                              placeholder="Ex: 2d6+@forca"
                              value={selectedNode.resourceConfig?.damageExpression ?? ""}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    damageExpression: e.target.value || undefined,
                                  },
                                })
                              }
                              className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] text-secondary-muted">
                              Tipo de Dano
                            </label>
                            <input
                              type="text"
                              aria-label="Tipo de dano do nó"
                              placeholder="Ex: cortante, fogo"
                              value={selectedNode.resourceConfig?.damageType ?? ""}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    damageType: e.target.value || undefined,
                                  },
                                })
                              }
                              className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                            />
                          </div>
                          <div>
                            <label className="mb-0.5 block text-[10px] text-secondary-muted">
                              Rolagem Extra
                            </label>
                            <input
                              type="text"
                              aria-label="Rolagem do nó"
                              placeholder="Ex: +2d6"
                              value={selectedNode.resourceConfig?.rollExpression ?? ""}
                              onChange={(e) =>
                                handleUpdateSelectedNode({
                                  resourceConfig: {
                                    ...selectedNode.resourceConfig,
                                    rollExpression: e.target.value || undefined,
                                  },
                                })
                              }
                              className="w-full rounded border border-secondary-border bg-dominant-deep px-2 py-1 text-secondary-pure"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Seletor de Ícone */}
                    <div>
                      <span className="mb-1 block font-semibold text-secondary-muted">Ícone</span>
                      <SkillTreeIconPicker
                        value={selectedNode.icon}
                        onChange={(nextIcon) => handleUpdateSelectedNode({ icon: nextIcon })}
                      />
                    </div>

                    {/* Construtor Visual de Efeitos */}
                    <EffectBuilder
                      effects={selectedNode.effects ?? []}
                      onChange={(nextEffects) => handleUpdateSelectedNode({ effects: nextEffects })}
                    />
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-secondary-muted">
                  <Sparkles size={20} className="text-accent/60" aria-hidden="true" />
                  <p className="font-semibold text-secondary-pure">Nenhum nó selecionado</p>
                  <p className="text-[11px]">
                    Clique em um nó para editar propriedades, arraste para reposicionar, use a alça
                    lateral para conectar ou dê duplo-clique no fundo para criar um nó.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Modal rápido: Inserir do Catálogo de Habilidades */}
      {showCatalogPicker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inserir habilidade do catálogo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-dominant-border bg-secondary-card p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-dominant-border pb-2">
              <h4 className="text-sm font-bold text-secondary-pure">
                Inserir do Catálogo de Habilidades
              </h4>
              <button
                type="button"
                onClick={() => setShowCatalogPicker(false)}
                aria-label="Fechar catálogo"
                className="rounded p-1 text-secondary-muted hover:text-secondary-pure cursor-pointer"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {isLoadingCatalog ? (
              <div className="flex justify-center py-6">
                <Spinner size="sm" />
              </div>
            ) : catalogTemplates.length === 0 ? (
              <p className="py-6 text-center text-xs text-secondary-muted">
                Nenhum template salvo ainda. Crie templates na aba &ldquo;Catálogo de
                Habilidades&rdquo;.
              </p>
            ) : (
              <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                {catalogTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      insertNodeFromTemplate(tpl);
                      setShowCatalogPicker(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg border border-dominant-border bg-dominant-deep/80 p-2.5 text-left hover:border-accent transition-colors cursor-pointer"
                  >
                    <SkillTreeIcon name={tpl.icon} size={16} className="text-accent shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-secondary-pure">{tpl.name}</p>
                      {tpl.description && (
                        <p className="truncate text-[10px] text-secondary-muted">
                          {tpl.description}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
