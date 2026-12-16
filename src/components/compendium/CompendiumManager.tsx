"use client";

import { useEffect, useState } from "react";
import { DynamicCompendiumForm } from "./DynamicCompendiumForm";

type Collection = { collectionType: string; label: string; itemSchema?: Record<string, unknown> };
type Entry = {
  _id: string;
  name: string;
  slug: string;
  origin: string;
  data: Record<string, unknown>;
  tags: string[];
};

export function CompendiumManager({
  systemId,
  campaignId,
}: {
  systemId: string;
  campaignId?: string | null;
}) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [active, setActive] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [q, setQ] = useState("");
  const [origin, setOrigin] = useState("");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [create, setCreate] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/compendium/systems")
      .then((response) => response.json())
      .then((json) => {
        if (cancelled) return;
        const system = json.data?.find((item: { systemId: string }) => item.systemId === systemId);
        const available = system?.compendiums ?? [];
        setCollections(available);
        if (available[0]) setActive((previous) => previous || available[0].collectionType);
      });
    return () => {
      cancelled = true;
    };
  }, [systemId]);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (origin) params.set("origin", origin);
    if (campaignId) params.set("campaignId", campaignId);
    void fetch(`/api/compendium/${systemId}/${active}?${params}`)
      .then((response) => response.json())
      .then((json) => {
        if (!cancelled) setEntries(json.data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [systemId, active, q, origin, campaignId]);

  const current = collections.find((collection) => collection.collectionType === active);
  async function refresh() {
    if (!active) return;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (origin) params.set("origin", origin);
    if (campaignId) params.set("campaignId", campaignId);
    const response = await fetch(`/api/compendium/${systemId}/${active}?${params}`);
    const json = await response.json();
    setEntries(json.data ?? []);
  }

  async function save(data: Record<string, unknown>, item?: Entry | null) {
    const payload = item
      ? { name: typeof data.name === "string" ? data.name : item.name, data }
      : {
          name: String(data.name ?? "Novo item"),
          slug: String(data.slug ?? `${Date.now()}`),
          data,
          tags: Array.isArray(data.tags) ? data.tags : [],
          campaignId: campaignId ?? null,
        };
    await fetch(
      item ? `/api/compendium/${systemId}/${active}/${item._id}` : `/api/compendium/${systemId}/${active}`,
      {
        method: item ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    setEditing(null);
    setCreate(false);
    await refresh();
  }

  async function clone(item: Entry) {
    await fetch(`/api/compendium/${systemId}/${active}/${item._id}/clone`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(
        campaignId ? { targetOrigin: "campaign_local", campaignId } : { targetOrigin: "master_global" },
      ),
    });
    await refresh();
  }

  return (
    <section className="space-y-4">
      <nav className="flex flex-wrap gap-2">
        {collections.map((collection) => (
          <button
            key={collection.collectionType}
            onClick={() => setActive(collection.collectionType)}
            className={`rounded px-3 py-2 ${active === collection.collectionType ? "bg-purple-700" : "bg-gray-800"}`}
          >
            {collection.label}
          </button>
        ))}
      </nav>
      <div className="flex flex-wrap gap-3">
        <input
          aria-label="Buscar"
          className="rounded bg-gray-900 p-2"
          placeholder="Buscar..."
          value={q}
          onChange={(event) => setQ(event.target.value)}
        />
        <select
          aria-label="Escopo"
          className="rounded bg-gray-900 p-2"
          value={origin}
          onChange={(event) => setOrigin(event.target.value)}
        >
          <option value="">Todos</option>
          <option value="plugin_seed">Oficial do Plugin</option>
          <option value="master_global">Homebrew Global</option>
          <option value="campaign_local">Da Campanha</option>
        </select>
        <button className="rounded bg-purple-700 px-3" onClick={() => setCreate(true)}>
          Criar entrada
        </button>
      </div>
      {(create || editing) && (
        <DynamicCompendiumForm
          schema={current?.itemSchema}
          initial={editing?.data}
          onSubmit={(data) => void save(data, editing)}
          onCancel={() => {
            setCreate(false);
            setEditing(null);
          }}
        />
      )}
      <div className="grid gap-3">
        {entries.map((entry) => (
          <article key={entry._id} className="rounded border border-gray-700 p-4">
            <h3 className="font-bold">{entry.name}</h3>
            <span className="text-xs text-gray-400">
              {entry.origin === "plugin_seed"
                ? "Oficial do Plugin"
                : entry.origin === "campaign_local"
                  ? "Da Campanha"
                  : "Homebrew Global"}
            </span>
            <pre className="mt-2 overflow-auto text-xs">{JSON.stringify(entry.data, null, 2)}</pre>
            {entry.origin === "plugin_seed" ? (
              <button className="mt-2 rounded bg-gray-700 px-3 py-1" onClick={() => void clone(entry)}>
                Clonar para Homebrew
              </button>
            ) : (
              <div className="mt-2 flex gap-2">
                <button onClick={() => setEditing(entry)}>Editar</button>
                <button
                  onClick={async () => {
                    await fetch(`/api/compendium/${systemId}/${active}/${entry._id}`, {
                      method: "DELETE",
                    });
                    await refresh();
                  }}
                >
                  Excluir
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export default CompendiumManager;
