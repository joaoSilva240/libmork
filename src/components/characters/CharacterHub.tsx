"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Pencil, ScrollText, Swords, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui";
import { CharacterHeroCard } from "./CharacterHeroCard";
import { Modal } from "@/components/ui/Modal";
import { CharacterProfileEditor } from "./CharacterProfileEditor";
import { ShareLink } from "./ShareLink";
import type { CharacterHub as CharacterHubData } from "@/lib/server/character-share-service";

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

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/characters/${params.id}/hub`, { credentials: "include" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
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
  }, [params.id]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Spinner size="lg" />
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

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pb-8">
      <header className="flex items-center justify-between border-b border-secondary-border bg-secondary-card px-4 py-3">
        <Link
          href="/player"
          className="flex items-center gap-2 text-sm font-bold text-secondary-pure hover:text-accent"
          aria-label="Voltar para Personagens"
        >
          <ArrowLeft className="h-5 w-5 text-accent" />
          Voltar para Personagens
        </Link>
        <div className="flex items-center gap-1">
          {hub.isOwner && (
            <>
              <button
                type="button"
                aria-label="Editar personagem"
                data-testid="edit-bio-button"
                onClick={() => setEditingBio(true)}
                className="rounded-lg p-3 text-accent hover:bg-dominant-container"
              >
                <Pencil className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Compartilhar personagem"
                onClick={() => setSharing(true)}
                className="rounded-lg p-3 text-accent hover:bg-dominant-container"
              >
                <Share2 className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </header>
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
      />

      {hub.activeSession && (
        <Link
          href={`/player?tab=campaigns&campaign=${hub.activeSession.campaignId}`}
          data-testid="session-active-link"
          className="flex items-center justify-center gap-2 rounded-lg border border-accent/50 bg-accent/15 px-4 py-3 text-sm font-bold text-accent transition-colors hover:bg-accent/25"
        >
          <Swords className="h-4 w-4 animate-pulse" />
          Sessão Ativa — Entrar em {hub.activeSession.campaignName}
        </Link>
      )}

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
          <Modal.Header className="flex items-center justify-between p-4">
            <h2 className="font-bold">Compartilhar</h2>
            <Modal.CloseButton />
          </Modal.Header>
          <Modal.Body className="p-4">
            <ShareLink characterId={hub.id} />
          </Modal.Body>
        </Modal>
      )}

      <div className="flex flex-col gap-3">
        <Link href={`/player/characters/${hub.id}/sheet`} data-testid="ver-ficha-link">
          <Button type="button" variant="primary" className="w-full justify-center py-3">
            <ScrollText className="h-4 w-4" />
            Ver Ficha
          </Button>
        </Link>
      </div>
    </div>
  );
}
