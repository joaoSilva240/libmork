"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Expand,
  GitBranch,
  LayoutGrid,
  Link2,
  List,
  Lock,
  Maximize2,
  Minimize2,
  Search,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  ComputedSkillNodeState,
  SkillNodeType,
  SkillNodeVisualState,
  SkillTreeEdgeDTO,
  SkillTreeLayoutMode,
  SkillTreeNodeDTO,
} from "@/lib/skill-tree/types";
import { SkillTreeIcon, formatSkillEffectLabel } from "./SkillTreeIcons";

export interface SkillTreeCanvasProps {
  nodes: SkillTreeNodeDTO[];
  edges: SkillTreeEdgeDTO[];
  layoutMode?: SkillTreeLayoutMode;
  mode: "player" | "editor";
  nodeStates?: Record<string, ComputedSkillNodeState>;
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  selectedEdgeId?: string | null;
  onSelectNode?: (nodeId: string, opts?: { shiftKey?: boolean }) => void;
  onNodeAction?: (nodeId: string) => void;
  onSelectEdge?: (edgeId: string | null) => void;
  onDeleteEdge?: (edgeId: string) => void;
  onMoveNode?: (nodeId: string, x: number, y: number) => void;
  onConnectNodes?: (sourceNodeId: string, targetNodeId: string) => void;
  onCanvasDoubleClick?: (pos: { x: number; y: number }) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  minHeightClass?: string;
  emptyMessage?: string;
}

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;
const SNAP_GRID = 20;

const NODE_SIZE: Record<SkillNodeType, number> = {
  root: 74,
  keystone: 70,
  notable: 58,
  minor: 48,
};

const NODE_ICON_SIZE: Record<SkillNodeType, number> = {
  root: 28,
  keystone: 24,
  notable: 20,
  minor: 17,
};

const STATE_LABEL_PT: Record<SkillNodeVisualState, string> = {
  unlocked: "Desbloqueado",
  draft: "Rascunho",
  available: "Disponível",
  locked: "Bloqueado",
  sealed_permanent: "Selado",
};

function snap(value: number): number {
  return Math.round(value / SNAP_GRID) * SNAP_GRID;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildBezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const cx1 = x1 + dx * 0.45;
  const cy1 = y1 + dy * 0.15;
  const cx2 = x1 + dx * 0.55;
  const cy2 = y1 + dy * 0.85;
  return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
}

export function SkillTreeCanvas({
  nodes,
  edges,
  layoutMode = "radial",
  mode,
  nodeStates,
  selectedNodeId,
  selectedNodeIds = [],
  selectedEdgeId,
  onSelectNode,
  onNodeAction,
  onSelectEdge,
  onDeleteEdge,
  onMoveNode,
  onConnectNodes,
  onCanvasDoubleClick,
  isFullscreen = false,
  onToggleFullscreen,
  minHeightClass = "h-[460px]",
  emptyMessage = "Nenhum nó cadastrado nesta árvore.",
}: SkillTreeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<"canvas" | "list">("canvas");
  const [search, setSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState<string>("all");
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  // Transformação da câmera (pan/zoom)
  const [camera, setCamera] = useState({ x: 0, y: 0, zoom: 0.85 });
  const [viewportSize, setViewportSize] = useState({ width: 760, height: 460 });

  // Interações de arrasto (pan, drag de nó no editor, drag de conexão no editor)
  const panStateRef = useRef<{
    active: boolean;
    startClientX: number;
    startClientY: number;
    originCamX: number;
    originCamY: number;
    moved: boolean;
  } | null>(null);

  const nodeDragRef = useRef<{
    nodeId: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const [connectingFrom, setConnectingFrom] = useState<{
    sourceId: string;
    cursorX: number;
    cursorY: number;
  } | null>(null);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const branches = useMemo(() => {
    const map = new Map<string, string>();
    for (const n of nodes) {
      if (n.branchName && n.branchName.trim()) {
        if (!map.has(n.branchName)) {
          map.set(n.branchName, n.branchColor || "#8b5cf6");
        }
      }
    }
    return Array.from(map.entries()).map(([name, color]) => ({ name, color }));
  }, [nodes]);

  // Calcula bounding box dos nós para Fit-to-View e Minimapa
  const bounds = useMemo(() => {
    if (nodes.length === 0) {
      return { minX: -240, maxX: 240, minY: -240, maxY: 240, width: 480, height: 480 };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const pad = 110;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;
    return {
      minX,
      maxX,
      minY,
      maxY,
      width: Math.max(260, maxX - minX),
      height: Math.max(260, maxY - minY),
    };
  }, [nodes]);

  const fitView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const w = rect?.width || viewportSize.width || 720;
    const h = rect?.height || viewportSize.height || 440;
    const scaleX = (w - 48) / bounds.width;
    const scaleY = (h - 72) / bounds.height;
    const zoom = clamp(Math.min(scaleX, scaleY, 1.05), MIN_ZOOM, 1.25);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;

    setCamera({
      x: w / 2 - centerX * zoom,
      y: h / 2 - centerY * zoom,
      zoom,
    });
  }, [bounds, viewportSize.height, viewportSize.width]);

  // Mede container e ajusta câmera inicial quando nós carregam
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
  }, [viewMode, isFullscreen]);

  const initialFitDoneRef = useRef(false);
  useEffect(() => {
    if (nodes.length > 0 && !initialFitDoneRef.current) {
      initialFitDoneRef.current = true;
      fitView();
    }
  }, [nodes.length, fitView]);

  // Destaque de caminho (ancestrais + descendentes) ao passar cursor
  const highlightedIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const incoming = new Map<string, string[]>();
    const outgoing = new Map<string, string[]>();
    for (const e of edges) {
      if (!outgoing.has(e.sourceNodeId)) outgoing.set(e.sourceNodeId, []);
      if (!incoming.has(e.targetNodeId)) incoming.set(e.targetNodeId, []);
      outgoing.get(e.sourceNodeId)!.push(e.targetNodeId);
      incoming.get(e.targetNodeId)!.push(e.sourceNodeId);
    }

    const set = new Set<string>([hoveredNodeId]);
    const upQueue = [hoveredNodeId];
    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      for (const p of incoming.get(curr) ?? []) {
        if (!set.has(p)) {
          set.add(p);
          upQueue.push(p);
        }
      }
    }
    const downQueue = [hoveredNodeId];
    while (downQueue.length > 0) {
      const curr = downQueue.shift()!;
      for (const c of outgoing.get(curr) ?? []) {
        if (!set.has(c)) {
          set.add(c);
          downQueue.push(c);
        }
      }
    }
    return set;
  }, [edges, hoveredNodeId]);

  // Agrupamento de arcos de exclusividade ("OU")
  const exclusiveArcs = useMemo(() => {
    const groups = new Map<string, SkillTreeNodeDTO[]>();
    for (const n of nodes) {
      if (!n.exclusiveGroup) continue;
      const key = n.exclusiveGroup.trim();
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(n);
    }

    const arcs: Array<{
      id: string;
      group: string;
      a: SkillTreeNodeDTO;
      b: SkillTreeNodeDTO;
      midX: number;
      midY: number;
      tone: "open" | "draft" | "sealed";
    }> = [];

    for (const [group, list] of groups.entries()) {
      if (list.length < 2) continue;
      // Ordena angularmente ou por X para conectar pares adjacentes sem poluir
      const sorted = [...list].sort((n1, n2) => {
        const a1 = Math.atan2(n1.y, n1.x);
        const a2 = Math.atan2(n2.y, n2.x);
        return a1 - a2;
      });
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        const stateA = nodeStates?.[a.id]?.state;
        const stateB = nodeStates?.[b.id]?.state;
        const tone =
          stateA === "sealed_permanent" || stateB === "sealed_permanent"
            ? "sealed"
            : stateA === "draft" || stateB === "draft"
              ? "draft"
              : "open";
        arcs.push({
          id: `${group}-${a.id}-${b.id}`,
          group,
          a,
          b,
          midX: (a.x + b.x) / 2,
          midY: (a.y + b.y) / 2,
          tone,
        });
      }
    }

    return arcs;
  }, [nodes, nodeStates]);

  // Filtro de busca e caminho
  const matchesFilter = useCallback(
    (node: SkillTreeNodeDTO) => {
      if (branchFilter !== "all" && node.nodeType !== "root" && node.branchName !== branchFilter) {
        return false;
      }
      const q = search.trim().toLowerCase();
      if (!q) return true;
      const inName = node.name.toLowerCase().includes(q);
      const inDesc = (node.description ?? "").toLowerCase().includes(q);
      const inBranch = (node.branchName ?? "").toLowerCase().includes(q);
      const inEffects = (node.effects ?? []).some((ef) =>
        formatSkillEffectLabel(ef).toLowerCase().includes(q),
      );
      return inName || inDesc || inBranch || inEffects;
    },
    [branchFilter, search],
  );

  // Conversão tela -> mundo
  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const localX = clientX - (rect?.left ?? 0);
      const localY = clientY - (rect?.top ?? 0);
      return {
        x: (localX - camera.x) / camera.zoom,
        y: (localY - camera.y) / camera.zoom,
      };
    },
    [camera.x, camera.y, camera.zoom],
  );

  // Zoom centrado no cursor
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (viewMode !== "canvas") return;
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    const pointerX = e.clientX - (rect?.left ?? 0);
    const pointerY = e.clientY - (rect?.top ?? 0);
    const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;

    setCamera((prev) => {
      const nextZoom = clamp(prev.zoom * zoomFactor, MIN_ZOOM, MAX_ZOOM);
      const worldX = (pointerX - prev.x) / prev.zoom;
      const worldY = (pointerY - prev.y) / prev.zoom;
      return {
        zoom: nextZoom,
        x: pointerX - worldX * nextZoom,
        y: pointerY - worldY * nextZoom,
      };
    });
  };

  const zoomBy = (factor: number) => {
    const cx = viewportSize.width / 2;
    const cy = viewportSize.height / 2;
    setCamera((prev) => {
      const nextZoom = clamp(prev.zoom * factor, MIN_ZOOM, MAX_ZOOM);
      const worldX = (cx - prev.x) / prev.zoom;
      const worldY = (cy - prev.y) / prev.zoom;
      return {
        zoom: nextZoom,
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
      };
    });
  };

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    onSelectEdge?.(null);
    panStateRef.current = {
      active: true,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originCamX: camera.x,
      originCamY: camera.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (connectingFrom) {
      const worldPos = clientToWorld(e.clientX, e.clientY);
      setConnectingFrom((prev) =>
        prev ? { ...prev, cursorX: worldPos.x, cursorY: worldPos.y } : null,
      );
      return;
    }

    if (nodeDragRef.current && mode === "editor" && onMoveNode) {
      const drag = nodeDragRef.current;
      const dx = (e.clientX - drag.startClientX) / camera.zoom;
      const dy = (e.clientY - drag.startClientY) / camera.zoom;
      if (Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        onMoveNode(drag.nodeId, snap(drag.originX + dx), snap(drag.originY + dy));
      }
      return;
    }

    if (panStateRef.current?.active) {
      const pan = panStateRef.current;
      const dx = e.clientX - pan.startClientX;
      const dy = e.clientY - pan.startClientY;
      if (Math.hypot(dx, dy) > 3) {
        pan.moved = true;
      }
      setCamera((prev) => ({
        ...prev,
        x: pan.originCamX + dx,
        y: pan.originCamY + dy,
      }));
    }
  };

  const handlePointerUp = () => {
    panStateRef.current = null;
    nodeDragRef.current = null;
    if (connectingFrom) {
      setConnectingFrom(null);
    }
  };

  const handleBackgroundDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (mode !== "editor" || !onCanvasDoubleClick) return;
    if ((e.target as HTMLElement).closest("[data-skill-node]")) return;
    const worldPos = clientToWorld(e.clientX, e.clientY);
    onCanvasDoubleClick({ x: snap(worldPos.x), y: snap(worldPos.y) });
  };

  // Agrupamento para o modo Lista (acessível + mobile)
  const listGroups = useMemo(() => {
    const grouped = new Map<string, SkillTreeNodeDTO[]>();
    const filtered = nodes.filter(matchesFilter);
    for (const node of filtered) {
      const key = node.nodeType === "root" ? "Origem" : node.branchName || "Geral";
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(node);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => a.minLevel - b.minLevel || a.tier - b.tier);
    }
    return Array.from(grouped.entries());
  }, [nodes, matchesFilter]);

  const multiSelectedSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);

  // Minimapa clique -> centraliza câmera no ponto
  const handleMinimapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const worldX = bounds.minX + rx * bounds.width;
    const worldY = bounds.minY + ry * bounds.height;
    setCamera((prev) => ({
      ...prev,
      x: viewportSize.width / 2 - worldX * prev.zoom,
      y: viewportSize.height / 2 - worldY * prev.zoom,
    }));
  };

  return (
    <div
      data-testid="skill-tree-canvas-wrapper"
      className="flex flex-col overflow-hidden rounded-xl border border-dominant-border bg-dominant-deep"
    >
      {/* Barra HUD Superior: Busca, Filtro de Caminhos, Canvas/Lista e Zoom */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dominant-border bg-secondary-card/90 px-2.5 py-2">
        <div className="flex flex-1 flex-wrap items-center gap-1.5 min-w-[200px]">
          <div className="relative flex-1 min-w-[140px] max-w-[220px]">
            <Search
              size={13}
              aria-hidden="true"
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-secondary-muted"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nó ou efeito..."
              aria-label="Buscar nó na árvore de habilidades"
              className="w-full rounded-md border border-secondary-border bg-dominant-deep py-1 pl-7 pr-2 text-xs text-secondary-pure placeholder:text-secondary-muted focus:border-accent focus:outline-none"
            />
          </div>

          {branches.length > 1 && (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Filtrar caminho">
              <button
                type="button"
                onClick={() => setBranchFilter("all")}
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  branchFilter === "all"
                    ? "border-accent bg-accent/20 text-accent-hover"
                    : "border-secondary-border bg-dominant-deep text-secondary-muted hover:text-secondary-pure"
                }`}
              >
                Todos
              </button>
              {branches.map((branch) => {
                const active = branchFilter === branch.name;
                return (
                  <button
                    key={branch.name}
                    type="button"
                    onClick={() => setBranchFilter(active ? "all" : branch.name)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "border-accent bg-accent/20 text-secondary-pure"
                        : "border-secondary-border bg-dominant-deep text-secondary-muted hover:text-secondary-pure"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: branch.color }}
                    />
                    <span className="truncate max-w-[110px]">{branch.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Toggle Canvas / Lista */}
          <div
            className="inline-flex rounded-md border border-secondary-border bg-dominant-deep p-0.5"
            role="group"
            aria-label="Modo de visualização da árvore"
          >
            <button
              type="button"
              data-testid="skill-tree-view-canvas"
              aria-pressed={viewMode === "canvas"}
              onClick={() => setViewMode("canvas")}
              title="Visualização em constelação"
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                viewMode === "canvas"
                  ? "bg-accent text-white"
                  : "text-secondary-muted hover:text-secondary-pure"
              }`}
            >
              <LayoutGrid size={12} aria-hidden="true" />
              <span>Canvas</span>
            </button>
            <button
              type="button"
              data-testid="skill-tree-view-list"
              aria-pressed={viewMode === "list"}
              onClick={() => setViewMode("list")}
              title="Visualização em lista acessível"
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                viewMode === "list"
                  ? "bg-accent text-white"
                  : "text-secondary-muted hover:text-secondary-pure"
              }`}
            >
              <List size={12} aria-hidden="true" />
              <span>Lista</span>
            </button>
          </div>

          {viewMode === "canvas" && (
            <>
              <button
                type="button"
                onClick={() => zoomBy(0.85)}
                aria-label="Reduzir zoom"
                title="Reduzir zoom"
                className="rounded-md border border-secondary-border bg-dominant-deep p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
              >
                <ZoomOut size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => zoomBy(1.15)}
                aria-label="Aumentar zoom"
                title="Aumentar zoom"
                className="rounded-md border border-secondary-border bg-dominant-deep p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
              >
                <ZoomIn size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={fitView}
                aria-label="Centralizar árvore"
                title="Centralizar e ajustar visão"
                className="rounded-md border border-secondary-border bg-dominant-deep p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
              >
                <Maximize2 size={13} aria-hidden="true" />
              </button>
            </>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              data-testid="skill-tree-fullscreen-btn"
              onClick={onToggleFullscreen}
              aria-label={isFullscreen ? "Sair da tela cheia" : "Abrir em tela cheia"}
              title={isFullscreen ? "Sair da tela cheia" : "Tela cheia"}
              className="rounded-md border border-secondary-border bg-dominant-deep p-1 text-secondary-muted hover:border-accent hover:text-secondary-pure cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 size={13} aria-hidden="true" />
              ) : (
                <Expand size={13} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Área Principal: Canvas Interativo OU Lista Acessível */}
      {nodes.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-16 text-center text-xs text-secondary-muted">
          <GitBranch size={24} className="text-accent/60" aria-hidden="true" />
          <p>{emptyMessage}</p>
        </div>
      ) : viewMode === "list" ? (
        <div
          data-testid="skill-tree-list-view"
          className="max-h-[520px] space-y-3 overflow-y-auto p-3"
        >
          {listGroups.map(([groupName, groupNodes]) => (
            <div key={groupName} className="space-y-1.5">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-secondary-muted">
                {groupName}
              </h4>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {groupNodes.map((node) => {
                  const st = nodeStates?.[node.id];
                  const visualState: SkillNodeVisualState = st?.state ?? "available";
                  const isSelected = selectedNodeId === node.id || multiSelectedSet.has(node.id);

                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-testid={`skill-list-node-${node.id}`}
                      onClick={(e) => {
                        onSelectNode?.(node.id, { shiftKey: e.shiftKey });
                        if (mode === "player") onNodeAction?.(node.id);
                      }}
                      className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                        visualState === "sealed_permanent"
                          ? "border-rose-900/60 bg-rose-950/20 opacity-60"
                          : visualState === "draft"
                            ? "border-amber-400/80 bg-amber-950/25"
                            : visualState === "unlocked"
                              ? "border-emerald-600/60 bg-emerald-950/20"
                              : isSelected
                                ? "border-accent bg-accent/15"
                                : "border-dominant-border bg-secondary-card/80 hover:border-accent/60"
                      }`}
                    >
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border"
                        style={{
                          borderColor:
                            visualState === "sealed_permanent"
                              ? "rgba(244,63,94,0.4)"
                              : node.branchColor,
                          backgroundColor: "rgba(15, 23, 42, 0.7)",
                        }}
                      >
                        <SkillTreeIcon name={node.icon} size={16} className="text-secondary-pure" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-bold text-secondary-pure">
                            {node.name}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold tabular-nums text-secondary-muted">
                            Nv {node.minLevel}
                            {node.maxRank > 1 ? ` · ${st?.effectiveRank ?? 0}/${node.maxRank}` : ""}
                          </span>
                        </div>
                        {node.description && (
                          <p className="line-clamp-2 text-[11px] text-secondary-muted">
                            {node.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <span className="rounded bg-dominant-deep px-1.5 py-0.5 text-[9px] font-semibold text-secondary-offwhite">
                            {STATE_LABEL_PT[visualState]}
                          </span>
                          {node.exclusiveGroup && (
                            <span className="rounded border border-amber-500/40 bg-amber-950/40 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                              Escolha Exclusiva
                            </span>
                          )}
                          {node.effects[0] && (
                            <span className="truncate text-[10px] text-accent-hover">
                              {formatSkillEffectLabel(node.effects[0], st?.effectiveRank || 1)}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          ref={containerRef}
          data-testid="skill-tree-canvas-stage"
          onWheel={handleWheel}
          onPointerDown={handleBackgroundPointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onDoubleClick={handleBackgroundDoubleClick}
          className={`relative w-full select-none overflow-hidden touch-none ${
            isFullscreen ? "flex-1 min-h-[70vh]" : minHeightClass
          } ${panStateRef.current?.active ? "cursor-grabbing" : "cursor-grab"}`}
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
            backgroundSize: `${Math.max(12, Math.round(28 * camera.zoom))}px ${Math.max(
              12,
              Math.round(28 * camera.zoom),
            )}px`,
            backgroundPosition: `${camera.x}px ${camera.y}px`,
          }}
        >
          {/* Mundo transformado (pan + zoom) */}
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
            }}
          >
            {/* Camada SVG: Anéis radiais, Arestas Bezier, Arcos OU e Linha de conexão temporária */}
            <svg
              className="pointer-events-none overflow-visible"
              width={1}
              height={1}
              style={{ position: "absolute", left: 0, top: 0 }}
            >
              {/* Anéis concêntricos sutis de constelação no modo radial */}
              {layoutMode === "radial" &&
                [175, 350, 525, 700].map((radius) => (
                  <circle
                    key={radius}
                    cx={0}
                    cy={0}
                    r={radius}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.12)"
                    strokeWidth={1}
                    strokeDasharray="4 8"
                  />
                ))}

              {/* Arcos de exclusividade mútua ("OU") */}
              {exclusiveArcs.map((arc) => {
                const strokeColor =
                  arc.tone === "sealed"
                    ? "rgba(244, 63, 94, 0.5)"
                    : arc.tone === "draft"
                      ? "rgba(251, 191, 36, 0.85)"
                      : "rgba(168, 85, 247, 0.55)";
                return (
                  <g key={arc.id}>
                    <line
                      x1={arc.a.x}
                      y1={arc.a.y}
                      x2={arc.b.x}
                      y2={arc.b.y}
                      stroke={strokeColor}
                      strokeWidth={1.5}
                      strokeDasharray="5 5"
                    />
                    <rect
                      x={arc.midX - 13}
                      y={arc.midY - 9}
                      width={26}
                      height={18}
                      rx={9}
                      fill="#0f172a"
                      stroke={strokeColor}
                      strokeWidth={1.2}
                    />
                    <text
                      x={arc.midX}
                      y={arc.midY + 3.5}
                      textAnchor="middle"
                      fill={arc.tone === "sealed" ? "#fda4af" : "#fde68a"}
                      fontSize={9}
                      fontWeight={700}
                    >
                      OU
                    </text>
                  </g>
                );
              })}

              {/* Arestas Bezier entre nós */}
              {edges.map((edge) => {
                const source = nodeMap.get(edge.sourceNodeId);
                const target = nodeMap.get(edge.targetNodeId);
                if (!source || !target) return null;

                const stSource = nodeStates?.[source.id]?.state;
                const stTarget = nodeStates?.[target.id]?.state;
                const isSelectedEdge = selectedEdgeId === edge.id;
                const isHighlighted =
                  !highlightedIds ||
                  (highlightedIds.has(source.id) && highlightedIds.has(target.id));

                let stroke = "rgba(148, 163, 184, 0.3)";
                let strokeWidth = 2;
                let dash: string | undefined;

                if (mode === "editor") {
                  stroke = isSelectedEdge ? "#f59e0b" : target.branchColor || "#8b5cf6";
                  strokeWidth = isSelectedEdge ? 3.5 : 2.2;
                } else if (stTarget === "sealed_permanent" || stSource === "sealed_permanent") {
                  stroke = "rgba(244, 63, 94, 0.35)";
                  dash = "5 5";
                } else if (stTarget === "draft") {
                  stroke = "#fbbf24";
                  strokeWidth = 3;
                  dash = "7 4";
                } else if (stTarget === "unlocked") {
                  stroke = target.branchColor || "#a855f7";
                  strokeWidth = 3;
                } else if (stTarget === "available") {
                  stroke = "rgba(226, 232, 240, 0.65)";
                  strokeWidth = 2.4;
                }

                const d = buildBezierPath(source.x, source.y, target.x, target.y);

                return (
                  <g key={edge.id} style={{ opacity: isHighlighted ? 1 : 0.2 }}>
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={strokeWidth}
                      strokeDasharray={dash}
                      strokeLinecap="round"
                    />
                    {mode === "editor" && (
                      <path
                        d={d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={14}
                        className="pointer-events-auto cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEdge?.(isSelectedEdge ? null : edge.id);
                        }}
                      />
                    )}
                  </g>
                );
              })}

              {/* Linha temporária enquanto conecta dois nós no modo editor */}
              {connectingFrom && nodeMap.has(connectingFrom.sourceId) && (
                <line
                  x1={nodeMap.get(connectingFrom.sourceId)!.x}
                  y1={nodeMap.get(connectingFrom.sourceId)!.y}
                  x2={connectingFrom.cursorX}
                  y2={connectingFrom.cursorY}
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                />
              )}
            </svg>

            {/* Camada HTML: Nós Interativos */}
            {nodes.map((node) => {
              const size = NODE_SIZE[node.nodeType] ?? 48;
              const iconSize = NODE_ICON_SIZE[node.nodeType] ?? 18;
              const st = nodeStates?.[node.id];
              const visualState: SkillNodeVisualState =
                mode === "editor" ? "unlocked" : (st?.state ?? "locked");
              const isSelected = selectedNodeId === node.id || multiSelectedSet.has(node.id);
              const isDimmedByFilter = !matchesFilter(node);
              const isDimmedByHover = Boolean(highlightedIds && !highlightedIds.has(node.id));
              const isKeystone = node.nodeType === "keystone";
              const isRoot = node.nodeType === "root";
              const isNotable = node.nodeType === "notable";

              const borderColor =
                visualState === "sealed_permanent"
                  ? "rgba(244, 63, 94, 0.55)"
                  : visualState === "draft"
                    ? "#fbbf24"
                    : visualState === "unlocked"
                      ? node.branchColor || "#a855f7"
                      : visualState === "available"
                        ? "rgba(226, 232, 240, 0.85)"
                        : "rgba(100, 116, 139, 0.45)";

              const bgStyle =
                visualState === "sealed_permanent"
                  ? "rgba(30, 12, 18, 0.92)"
                  : visualState === "draft"
                    ? "rgba(69, 26, 3, 0.92)"
                    : visualState === "unlocked"
                      ? "rgba(15, 23, 42, 0.95)"
                      : visualState === "available"
                        ? "rgba(30, 41, 59, 0.92)"
                        : "rgba(15, 23, 42, 0.72)";

              const glowShadow =
                visualState === "draft"
                  ? "0 0 18px rgba(251, 191, 36, 0.55)"
                  : visualState === "unlocked"
                    ? `0 0 ${isRoot || isKeystone ? 20 : 12}px ${node.branchColor}66`
                    : visualState === "available"
                      ? "0 0 12px rgba(226, 232, 240, 0.35)"
                      : "none";

              return (
                <div
                  key={node.id}
                  data-skill-node={node.id}
                  className="absolute"
                  style={{
                    left: node.x - size / 2,
                    top: node.y - size / 2,
                    width: size,
                    height: size,
                    opacity: isDimmedByFilter ? 0.18 : isDimmedByHover ? 0.35 : 1,
                    transition: "opacity 150ms ease",
                  }}
                  onMouseEnter={() => setHoveredNodeId(node.id)}
                  onMouseLeave={() => setHoveredNodeId((prev) => (prev === node.id ? null : prev))}
                >
                  <button
                    type="button"
                    data-testid={`skill-node-${node.id}`}
                    data-node-state={visualState}
                    aria-label={`${node.name} (${STATE_LABEL_PT[visualState]})`}
                    title={`${node.name} — ${STATE_LABEL_PT[visualState]}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      if (connectingFrom) {
                        if (connectingFrom.sourceId !== node.id) {
                          onConnectNodes?.(connectingFrom.sourceId, node.id);
                        }
                        setConnectingFrom(null);
                        return;
                      }
                      if (mode === "editor" && onMoveNode) {
                        nodeDragRef.current = {
                          nodeId: node.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          originX: node.x,
                          originY: node.y,
                          moved: false,
                        };
                      }
                    }}
                    onPointerUp={(e) => {
                      if (connectingFrom && connectingFrom.sourceId !== node.id) {
                        e.stopPropagation();
                        onConnectNodes?.(connectingFrom.sourceId, node.id);
                        setConnectingFrom(null);
                      }
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (nodeDragRef.current?.moved) return;
                      onSelectNode?.(node.id, { shiftKey: e.shiftKey });
                      if (mode === "player") {
                        onNodeAction?.(node.id);
                      }
                    }}
                    className={`relative flex h-full w-full items-center justify-center transition-transform hover:scale-105 cursor-pointer focus:outline-none ${
                      isRoot
                        ? "rounded-full ring-2 ring-offset-2 ring-offset-dominant-deep"
                        : isNotable
                          ? "rounded-xl"
                          : isKeystone
                            ? "rounded-lg"
                            : "rounded-full"
                    } ${visualState === "available" ? "animate-pulse" : ""} ${
                      isSelected ? "ring-2 ring-white ring-offset-2 ring-offset-dominant-deep" : ""
                    }`}
                    style={{
                      backgroundColor: bgStyle,
                      border: `2px solid ${borderColor}`,
                      boxShadow: glowShadow,
                      clipPath: isKeystone
                        ? "polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)"
                        : undefined,
                    }}
                  >
                    <SkillTreeIcon
                      name={node.icon}
                      size={iconSize}
                      className={
                        visualState === "sealed_permanent"
                          ? "text-rose-400/50"
                          : visualState === "locked"
                            ? "text-slate-500"
                            : visualState === "draft"
                              ? "text-amber-300"
                              : "text-white"
                      }
                    />

                    {/* Overlay de selo permanente */}
                    {visualState === "sealed_permanent" && (
                      <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-rose-950/45">
                        <Ban size={18} className="text-rose-400" aria-hidden="true" />
                      </span>
                    )}

                    {/* Cadeado sutil quando bloqueado por nível/pré-requisito */}
                    {visualState === "locked" && mode === "player" && (
                      <span className="pointer-events-none absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-400">
                        <Lock size={9} aria-hidden="true" />
                      </span>
                    )}
                  </button>

                  {/* Badge Multi-Rank (ex: 1/3) */}
                  {node.maxRank > 1 && (
                    <span
                      data-testid={`skill-node-rank-${node.id}`}
                      className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-dominant-border bg-dominant-deep px-1.5 py-0.2 text-[9px] font-bold tabular-nums text-secondary-pure shadow"
                    >
                      {mode === "editor"
                        ? `0/${node.maxRank}`
                        : `${st?.effectiveRank ?? 0}/${node.maxRank}`}
                    </span>
                  )}

                  {/* Rótulo compacto abaixo do nó */}
                  <span
                    className={`pointer-events-none absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-dominant-deep/85 px-1.5 py-0.5 text-[10px] font-semibold shadow-xs ${
                      node.maxRank > 1 ? "top-[calc(100%+12px)]" : "top-[calc(100%+4px)]"
                    } ${
                      visualState === "sealed_permanent"
                        ? "text-rose-400/70 line-through"
                        : visualState === "locked"
                          ? "text-secondary-muted"
                          : "text-secondary-pure"
                    }`}
                  >
                    {node.name}
                  </span>

                  {/* Alça de conexão no modo Editor */}
                  {mode === "editor" && onConnectNodes && (
                    <button
                      type="button"
                      data-testid={`skill-node-connect-${node.id}`}
                      title="Arraste até outro nó para conectar pré-requisito"
                      aria-label={`Conectar ${node.name} a outro nó`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setConnectingFrom({
                          sourceId: node.id,
                          cursorX: node.x,
                          cursorY: node.y,
                        });
                      }}
                      className="absolute -right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border border-accent bg-dominant-deep text-accent-hover shadow hover:bg-accent hover:text-white cursor-crosshair"
                    >
                      <Link2 size={10} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Ação contextual para apagar aresta selecionada no Editor */}
          {mode === "editor" && selectedEdgeId && onDeleteEdge && (
            <div className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-amber-500/50 bg-secondary-card/95 px-2.5 py-1.5 text-xs shadow-lg">
              <span className="font-semibold text-amber-300">Conexão selecionada</span>
              <button
                type="button"
                data-testid="skill-edge-delete-btn"
                onClick={() => onDeleteEdge(selectedEdgeId)}
                className="inline-flex items-center gap-1 rounded bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-600 cursor-pointer"
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>Remover</span>
              </button>
            </div>
          )}

          {/* Minimapa SVG clicável no canto inferior direito */}
          <div className="absolute bottom-2.5 right-2.5 z-20 hidden overflow-hidden rounded-lg border border-dominant-border bg-secondary-card/90 p-1 shadow-lg backdrop-blur-xs sm:block">
            <svg
              data-testid="skill-tree-minimap"
              width={118}
              height={84}
              viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
              onClick={handleMinimapClick}
              className="cursor-pointer"
              aria-label="Minimapa da árvore de habilidades"
            >
              {edges.map((edge) => {
                const s = nodeMap.get(edge.sourceNodeId);
                const t = nodeMap.get(edge.targetNodeId);
                if (!s || !t) return null;
                return (
                  <line
                    key={edge.id}
                    x1={s.x}
                    y1={s.y}
                    x2={t.x}
                    y2={t.y}
                    stroke="rgba(148,163,184,0.35)"
                    strokeWidth={6}
                  />
                );
              })}
              {nodes.map((node) => {
                const st = nodeStates?.[node.id]?.state;
                const fill =
                  st === "draft"
                    ? "#fbbf24"
                    : st === "unlocked"
                      ? node.branchColor || "#a855f7"
                      : st === "sealed_permanent"
                        ? "#f43f5e"
                        : "#64748b";
                return (
                  <circle
                    key={node.id}
                    cx={node.x}
                    cy={node.y}
                    r={node.nodeType === "root" || node.nodeType === "keystone" ? 22 : 14}
                    fill={fill}
                  />
                );
              })}
              {/* Retângulo da câmera atual */}
              <rect
                x={-camera.x / camera.zoom}
                y={-camera.y / camera.zoom}
                width={viewportSize.width / camera.zoom}
                height={viewportSize.height / camera.zoom}
                fill="rgba(168, 85, 247, 0.08)"
                stroke="#a855f7"
                strokeWidth={10}
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
