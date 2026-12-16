"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { BookOpen, Pencil, ScrollText, Swords, Share2 } from "lucide-react";
import {
  PlayerHeader,
  PLAYER_HEADER_OFFSET_CLASS,
  type PlayerHeaderMenuItem,
} from "@/components/player/PlayerHeader";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui";
import { CharacterHeroCard } from "./CharacterHeroCard";
import { Modal } from "@/components/ui/Modal";
import { CharacterProfileEditor } from "./CharacterProfileEditor";
import { ShareLink } from "./ShareLink";
import type { CharacterHub as CharacterHubData } from "@/lib/server/character-share-service";
import type { PluginCharacterRecord } from "@libmork/sdk";
import { defaultPluginRegistry } from "@/lib/plugins/registry";

/**
 * Hub off-session do personagem (Issue #79): imersão e narrativa antes da
 * ficha operacional. Rota primária de /player/characters/[id].
 */
export function CharacterHub() {
  const params = useParams<{ id: string }>();
  const [hub, setHub] = useState<CharacterHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingBio, setEditingBio] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [pluginCharacter, setPluginCharacter] = useState<PluginCharacterRecord | null>(null);
  const [pluginLookupVersion, setPluginLookupVersion] = useState(0);

  useEffect(
    () => defaultPluginRegistry.subscribeRegistry(() => setPluginLookupVersion((value) => value + 1)),
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHub(null);
    setPluginCharacter(null);
    fetch(`/api/characters/${params.id}/plugin`, { credentials: "include" })
      .then(async (pluginResponse) => {
        if (pluginResponse.ok) {
          const pluginResult = await pluginResponse.json().catch(() => null);
          if (pluginResult?.success && pluginResult.data?.id === params.id) {
            if (!cancelled) setPluginCharacter(pluginResult.data as PluginCharacterRecord);
            return null;
          }
        }
        return fetch(`/api/characters/${params.id}/hub`, { credentials: "include" });
      })
      .then((response) => (response ? response.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (data.success) {
          setHub(data.data as CharacterHubData);
        } else {
          setError(data.error ?? "Erro ao carregar personagem");
        }
      })
      .catch(() => {
        if (!cancelled) setError("Erro ao carregar personagem");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id, pluginLookupVersion]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (pluginCharacter) {
    const plugin = defaultPluginRegistry.getPlugin(pluginCharacter.systemId);
    const exportCharacter = () => {
      const blob = new Blob([JSON.stringify(pluginCharacter, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${pluginCharacter.summary.name || "ficha"}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    };
    return (
      <div className={`mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 pb-8 ${PLAYER_HEADER_OFFSET_CLASS}`}>
        <PlayerHeader title={pluginCharacter.summary.name} subtitle={plugin?.manifest.name ?? "Sistema indisponível"} backHref="/player" backAriaLabel="Voltar para Personagens" />
        <section className="rounded-2xl border border-secondary-border bg-secondary-card p-5 shadow-sm">
          <h2 className="text-lg font-bold text-secondary-pure">Ficha de plugin</h2>
          <p className="mt-2 text-sm text-secondary-muted">{pluginCharacter.summary.subtitle ?? "Os detalhes da ficha ficam disponíveis na ficha completa."}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/player/characters/${pluginCharacter.id}/sheet`}><Button variant="primary">Ver Ficha</Button></Link>
            <button type="button" onClick={exportCharacter} className="rounded-lg border border-secondary-border px-4 py-2 text-sm font-semibold text-secondary-pure">Exportar JSON</button>
          </div>
        </section>
      </div>
    );
  }

  if (error || !hub) {
    return (
      <div className="mx-auto max-w-md rounded-lg border border-accent-vibrant/40 bg-accent-dark/30 p-6 text-center">
        <p className="text-secondary-pure">{error ?? "Personagem não encontrado"}</p>
      </div>
    );
  }

  const pageMenuItems: PlayerHeaderMenuItem[] = hub.isOwner
    ? [
        {
          id: "edit-character",
          label: "Editar perfil",
          icon: <Pencil className="h-4 w-4 text-accent" aria-hidden="true" />,
          onClick: () => setEditingBio(true),
        },
        {
          id: "share-character",
          label: "Compartilhar ficha",
          icon: <Share2 className="h-4 w-4 text-accent" aria-hidden="true" />,
          onClick: () => setSharing(true),
        },
      ]
    : [];

  return (
    <div
      className={`mx-auto flex w-full max-w-2xl lg:max-w-6xl flex-col gap-5 px-4 pb-[calc(2rem+env(safe-area-inset-bottom,0px))] ${PLAYER_HEADER_OFFSET_CLASS}`}
    >
      <PlayerHeader
        title={hub.name}
        subtitle={[hub.raceName, hub.className].filter(Boolean).join(" · ") || "Ficha Offline"}
        backHref="/player"
        backAriaLabel="Voltar para Personagens"
        pageMenuLabel="Ações do Personagem"
        pageMenuItems={pageMenuItems}
      />

      {/* Cabeçalho Panorâmico do Personagem */}
      <CharacterHeroCard
        name={hub.name}
        imageUrl={hub.imageUrl}
        bannerUrl={hub.bannerUrl}
        description={hub.description}
        level={hub.level}
        xp={hub.xp}
        xpToNextLevel={hub.xpToNextLevel}
        raceName={hub.raceName}
        className={hub.className}
        hideNarrative
      />

      {/* Área Inferior: 1 coluna no mobile, 2 colunas equilibradas no desktop */}
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <section
          aria-label="História e crônicas do personagem"
          className="rounded-2xl border border-secondary-border bg-secondary-card p-5 shadow-sm lg:col-span-8 lg:p-6"
        >
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-secondary-border pb-3">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-secondary-muted">
              <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>História &amp; Crônicas</span>
            </h3>
            {hub.isOwner && (
              <button
                type="button"
                onClick={() => setEditingBio(true)}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-dominant-container cursor-pointer touch-manipulation"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Editar biografia</span>
              </button>
            )}
          </div>
          {hub.description ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-secondary-offwhite lg:text-base lg:leading-7">
              {hub.description}
            </p>
          ) : (
            <p className="py-4 text-sm italic text-secondary-muted">Sem biografia ainda.</p>
          )}
        </section>

        <aside className="flex flex-col gap-3 lg:col-span-4 lg:sticky lg:top-[calc(6rem+env(safe-area-inset-top,0px))]">
          {hub.activeSession && (
            <Link
              href={`/player?tab=campaigns&campaign=${hub.activeSession.campaignId}`}
              data-testid="session-active-link"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-accent/50 bg-accent/15 px-4 py-3 text-center text-sm font-bold text-accent transition-colors hover:bg-accent/25 touch-manipulation"
            >
              <Swords className="h-4 w-4 shrink-0 animate-pulse" aria-hidden="true" />
              <span>Sessão Ativa — Entrar em {hub.activeSession.campaignName}</span>
            </Link>
          )}

          <div className="rounded-2xl border border-secondary-border bg-secondary-card p-5 shadow-sm space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-secondary-muted">
                Acesso à Mesa
              </p>
              <p className="mt-1 text-xs text-secondary-muted">
                Abra a ficha completa para rolagens, combate, inventário e árvore de habilidades.
              </p>
            </div>

            <Link
              href={`/player/characters/${hub.id}/sheet`}
              data-testid="ver-ficha-link"
              className="block"
            >
              <Button
                type="button"
                variant="primary"
                className="min-h-[44px] w-full justify-center gap-2 py-3 touch-manipulation"
              >
                <ScrollText className="h-4 w-4" aria-hidden="true" />
                Ver Ficha
              </Button>
            </Link>

            {hub.isOwner && (
              <div className="grid grid-cols-2 gap-2 border-t border-secondary-border pt-3">
                <button
                  type="button"
                  aria-label="Editar personagem"
                  data-testid="edit-bio-button"
                  onClick={() => setEditingBio(true)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-secondary-border bg-dominant-deep/70 px-3 py-2 text-xs font-semibold text-secondary-pure transition-colors hover:border-accent hover:text-accent cursor-pointer touch-manipulation"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Editar</span>
                </button>
                <button
                  type="button"
                  aria-label="Compartilhar personagem"
                  onClick={() => setSharing(true)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-secondary-border bg-dominant-deep/70 px-3 py-2 text-xs font-semibold text-secondary-pure transition-colors hover:border-accent hover:text-accent cursor-pointer touch-manipulation"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Compartilhar</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>

      {hub.isOwner && editingBio && (
        <CharacterProfileEditor
          character={hub}
          onClose={() => setEditingBio(false)}
          onSaved={(patch) => setHub((prev) => (prev ? { ...prev, ...patch } : prev))}
        />
      )}
      {hub.isOwner && sharing && (
        <Modal
          isOpen
          onClose={() => setSharing(false)}
          ariaLabel="Compartilhar personagem"
          className="max-w-md rounded-xl border border-secondary-border bg-secondary-card"
        >
          <Modal.Header className="flex items-center justify-between border-b border-secondary-border p-4">
            <h2 className="font-bold text-secondary-pure">Compartilhar</h2>
            <Modal.CloseButton className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-secondary-muted hover:bg-dominant-container hover:text-secondary-pure" />
          </Modal.Header>
          <Modal.Body className="p-4">
            <ShareLink characterId={hub.id} />
          </Modal.Body>
        </Modal>
      )}
    </div>
  );
}
