"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Map as MapIcon, Plus, Search, X } from "lucide-react";
import type { Campaign } from "@/types";
import { Spinner, Button } from "@/components/ui";

const LAST_CAMPAIGN_KEY = "libmork:last-campaign-id";

const SYSTEM_META: Record<string, { label: string; order: number }> = {
  d20_mod: { label: "D&D / d20", order: 1 },
  dual_d20_sum: { label: "2d20 somado", order: 2 },
  fallout_2d20: { label: "Fallout 2d20", order: 3 },
  pf2e: { label: "Pathfinder 2e", order: 5 },
  missing_zero: { label: "MISSING", order: 4 },
};

function renderSystemBadge(rulesEngine: string) {
  if (rulesEngine === "fallout_2d20") {
    return (
      <span
        style={{ fontFamily: "var(--font-overseer), 'Overseer', sans-serif" }}
        className="inline-flex items-center rounded border border-[#ffc200]/75 bg-[#0c3260] px-2 py-0.5 text-xs font-bold tracking-wider text-[#ffc200] drop-shadow-sm"
      >
        Fallout 2d20
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded bg-dominant-dark/90 border border-dominant-border px-2 py-1 text-secondary-pure text-[11px] drop-shadow-sm">
      {rulesEngine === "pf2e" ? (
        "Pathfinder 2e"
      ) : rulesEngine === "missing_zero" ? (
        "MISSING — Edição ZERO"
      ) : rulesEngine === "d20_mod" ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src="/DD-Logo.png" alt="D&D" className="h-4 w-auto object-contain inline-block" />
      ) : (
        "2d20 somado"
      )}
    </span>
  );
}

export function CampaignList() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [systemFilter, setSystemFilter] = useState<string>("all");
  const [lastCampaignId, setLastCampaignId] = useState<string | null>(null);

  useEffect(() => {
    try {
      setLastCampaignId(window.localStorage.getItem(LAST_CAMPAIGN_KEY));
    } catch {
      // ignora erros de storage
    }
  }, []);

  useEffect(() => {
    async function loadCampaigns() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      try {
        const response = await fetch("/api/campaigns", {
          credentials: "include",
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));

          if (response.status === 401) {
            await fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(
              () => {},
            );
            window.location.href = "/login";
            return;
          }

          setError(data.error || "Erro ao carregar campanhas");
          setIsLoading(false);
          return;
        }

        const data = await response.json();
        setCampaigns(data.data);
      } catch (err: any) {
        clearTimeout(timeoutId);
        if (err.name === "AbortError") {
          setError("Tempo esgotado. Verifique sua conexão.");
        } else {
          setError("Erro de conexão. Tente novamente.");
        }
      } finally {
        setIsLoading(false);
      }
    }

    loadCampaigns();
  }, []);

  const resumeCampaign = useMemo(
    () => (lastCampaignId ? (campaigns.find((c) => c.id === lastCampaignId) ?? null) : null),
    [campaigns, lastCampaignId],
  );

  const systemChips = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of campaigns) {
      counts.set(c.rulesEngine, (counts.get(c.rulesEngine) ?? 0) + 1);
    }

    const entries = Array.from(counts.entries())
      .map(([engine, count]) => ({
        id: engine,
        label: SYSTEM_META[engine]?.label ?? engine,
        order: SYSTEM_META[engine]?.order ?? 99,
        count,
      }))
      .sort((a, b) => a.order - b.order);

    return [{ id: "all", label: "Todas", count: campaigns.length }, ...entries];
  }, [campaigns]);

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (systemFilter !== "all" && c.rulesEngine !== systemFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        Boolean(c.description && c.description.toLowerCase().includes(q))
      );
    });
  }, [campaigns, searchQuery, systemFilter]);

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center py-12 min-h-[300px]">
        <Spinner size="lg" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-accent-vibrant/40 bg-accent-dark/30 p-4 text-secondary-pure">
        {error}
      </div>
    );
  }

  if (campaigns.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="mb-4 text-secondary-muted">Você ainda não tem campanhas.</p>
        <Link href="/master/campaigns/new">
          <Button variant="master" className="px-6 py-3">
            Criar Campanha
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-secondary-pure">Minhas Campanhas</h2>
        <Link href="/master/campaigns/new">
          <Button variant="master" className="inline-flex items-center gap-1.5">
            <Plus size={15} aria-hidden="true" />
            <span>Nova Campanha</span>
          </Button>
        </Link>
      </div>

      {/* Faixa "Retomar Mesa" para a última campanha acessada */}
      {resumeCampaign && (
        <div
          data-testid="resume-campaign-banner"
          className="relative overflow-hidden rounded-xl border border-accent/40 bg-secondary-card p-4 shadow-lg"
          style={
            resumeCampaign.coverImageUrl
              ? {
                  backgroundImage: `url(${resumeCampaign.coverImageUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        >
          {resumeCampaign.coverImageUrl && (
            <div className="absolute inset-0 bg-gradient-to-r from-dominant-deep via-dominant-deep/90 to-dominant-deep/70 pointer-events-none" />
          )}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-accent-hover">
                Retomar Mesa
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-secondary-pure truncate">
                  {resumeCampaign.name}
                </h3>
                {renderSystemBadge(resumeCampaign.rulesEngine)}
              </div>
            </div>
            <Link
              href={`/master/campaigns/${resumeCampaign.id}`}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-accent-hover transition-colors"
            >
              <span>Abrir Escudo</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}

      {/* Barra de Busca e Filtros por Sistema */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar campanha por nome ou descrição..."
            aria-label="Buscar campanhas"
            className="w-full rounded-lg border border-secondary-border bg-secondary-card py-2 pl-9 pr-8 text-xs text-secondary-pure placeholder:text-secondary-muted outline-none focus:border-accent focus:ring-1 focus:ring-accent"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-secondary-muted hover:text-secondary-pure cursor-pointer"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        {systemChips.length > 2 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filtrar por sistema"
          >
            {systemChips.map((chip) => {
              const isSelected = systemFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSystemFilter(chip.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? "border-accent bg-accent/20 text-accent-hover font-semibold"
                      : "border-secondary-border bg-secondary-card text-secondary-muted hover:text-secondary-pure"
                  }`}
                >
                  <span>{chip.label}</span>
                  <span className="tabular-nums text-[10px] opacity-80">({chip.count})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {filteredCampaigns.length === 0 ? (
        <div
          data-testid="campaigns-empty-filter"
          className="rounded-xl border border-dashed border-secondary-border bg-secondary-card/50 p-8 text-center space-y-3"
        >
          <p className="text-sm text-secondary-muted">
            Nenhuma campanha encontrada para os filtros atuais.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setSystemFilter("all");
            }}
            className="rounded-lg border border-secondary-border bg-dominant-container px-3 py-1.5 text-xs font-semibold text-secondary-pure hover:bg-dominant-dark transition-colors cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCampaigns.map((campaign) => (
            <Link
              key={campaign.id}
              href={`/master/campaigns/${campaign.id}`}
              className="group relative overflow-hidden block rounded-xl border border-secondary-border bg-secondary-card p-5 transition-all hover:border-accent hover:shadow-[0_0_20px_rgba(147,51,234,0.25)]"
              style={
                campaign.coverImageUrl
                  ? {
                      backgroundImage: `url(${campaign.coverImageUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                    }
                  : undefined
              }
            >
              {campaign.coverImageUrl && (
                <div className="absolute inset-0 bg-gradient-to-t from-dominant-deep via-dominant-deep/85 to-dominant-deep/65 group-hover:via-dominant-deep/75 transition-colors pointer-events-none" />
              )}

              <div className="relative z-10">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold text-secondary-pure drop-shadow-md group-hover:text-accent-hover transition-colors">
                    {campaign.name}
                  </h3>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {campaign.pvpEnabled && (
                      <span className="rounded bg-accent-dark/90 border border-accent-vibrant/50 px-2 py-0.5 text-[10px] font-semibold text-secondary-pure drop-shadow">
                        PvP
                      </span>
                    )}
                    {campaign.worldMapUrl && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-950/90 border border-emerald-700/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 drop-shadow">
                        <MapIcon size={11} aria-hidden="true" />
                        <span>Mapa</span>
                      </span>
                    )}
                  </div>
                </div>

                {campaign.description && (
                  <p className="mt-1 text-xs text-secondary-offwhite line-clamp-2 drop-shadow-sm">
                    {campaign.description}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap gap-2 text-xs text-secondary-muted">
                  {renderSystemBadge(campaign.rulesEngine)}
                  {campaign.difficultyModifierShadowPoints > 0 && (
                    <span className="rounded bg-accent/20 border border-accent/40 px-2 py-1 text-accent-hover text-[11px] drop-shadow-sm">
                      Sombra +{campaign.difficultyModifierShadowPoints}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
