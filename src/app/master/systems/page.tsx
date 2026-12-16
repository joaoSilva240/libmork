"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Blocks, BookOpen, Check, Download, ExternalLink, FileUp, LoaderCircle, Package, RefreshCw, Search, Settings2, Trash2, UploadCloud } from "lucide-react";
import { isSdkVersionCompatible, LIBMORK_SDK_VERSION } from "@libmork/sdk";
import { PluginLoader } from "@/lib/plugins/runtime-loader";
import { defaultPluginRegistry } from "@/lib/plugins/registry";

type Manifest = { id: string; name: string; version: string; assetVersion?: string; sdkVersion: string; description: string; entries?: { client?: string; styles?: string }; author?: unknown; categories?: string[]; tags?: string[]; permissions?: string[]; compendiums?: Array<{ collectionType: string; label: string }>; documents?: Array<{ docKey: string; title: string; source: { type: string; expectedEdition?: string } }>; changelog?: string };
type Plugin = { id: string; version: string; enabled: boolean; isBuiltin: boolean; checksumSha256?: string | null; manifest: Manifest | null; dependentSheets: number; dependentCampaigns: number; documentBindings?: Array<{ docKey: string; libraryDocumentId: string | null }> };
type Tab = "explore" | "installed" | "manual";

export default function SystemsPage() {
  const [tab, setTab] = useState<Tab>("explore");
  const [catalog, setCatalog] = useState<any[]>([]);
  const [installed, setInstalled] = useState<Plugin[]>([]);
  const [localBuilds, setLocalBuilds] = useState<Manifest[]>([]);
  const [activeLocalBuilds, setActiveLocalBuilds] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Manifest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [packageUrl, setPackageUrl] = useState("");
  const [upload, setUpload] = useState<File | null>(null);
  const [sha256, setSha256] = useState("");
  const localLoader = useRef<PluginLoader | null>(null);
  const activeVersions = useRef<Record<string, string>>({});
  const pollingLocalBuilds = useRef(false);

  useEffect(() => {
    localLoader.current = new PluginLoader({ registry: defaultPluginRegistry, baseUrl: "/api/plugins/local" });
  }, []);

  const load = useCallback(async () => {
    setError("");
    try {
      const [registryResponse, installedResponse] = await Promise.all([fetch(`/api/plugins/registry?q=${encodeURIComponent(query)}`), fetch("/api/plugins")]);
      const registryBody = await registryResponse.json();
      const installedBody = await installedResponse.json();
      if (!registryResponse.ok) throw new Error(registryBody.error || "Falha no catálogo.");
      if (!installedResponse.ok) throw new Error(installedBody.error || "Falha ao carregar instalações.");
      setCatalog(registryBody.data ?? []); setInstalled(installedBody.data ?? []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Erro ao carregar Sistemas."); }
  }, [query]);

  useEffect(() => { void load(); }, [load]);
  const installedById = useMemo(() => new Map(installed.map((plugin) => [plugin.id, plugin])), [installed]);

  async function install(source?: { url?: string; sha256?: string }, file?: File) {
    setBusy(true); setError(""); setNotice("");
    try {
      let response: Response;
      if (file) { const form = new FormData(); form.set("package", file); if (sha256) form.set("sha256", sha256); response = await fetch("/api/plugins/install", { method: "POST", body: form }); }
      else response = await fetch("/api/plugins/install", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(source) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Falha ao instalar plugin.");
      setNotice(`${body.data.manifest.name} ${body.data.manifest.version} instalado.`); setSelected(null); setUpload(null); setPackageUrl(""); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao instalar plugin."); }
    finally { setBusy(false); }
  }

  async function manage(plugin: Plugin, action: "toggle" | "remove") {
    if (action === "remove" && !window.confirm(`Remover ${plugin.manifest?.name ?? plugin.id}? Fichas e campanhas serão preservadas.`)) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/plugins/${encodeURIComponent(plugin.id)}`, action === "remove" ? { method: "DELETE" } : { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ enabled: !plugin.enabled }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || "Falha ao atualizar plugin."); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao atualizar plugin."); }
    finally { setBusy(false); }
  }

  const detectLocalBuilds = useCallback(async (reloadChanged = false) => {
    if (pollingLocalBuilds.current) return;
    pollingLocalBuilds.current = true;
    try {
      const response = await fetch("/api/plugins/local", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Falha ao procurar builds locais.");
      const builds: Manifest[] = body.data ?? [];
      setLocalBuilds(builds);
      if (reloadChanged && localLoader.current) {
        const present = new Set(builds.map((build) => build.id));
        for (const id of Object.keys(activeVersions.current)) {
          if (!present.has(id)) { await localLoader.current.unloadPlugin(id); delete activeVersions.current[id]; }
        }
        for (const build of builds) {
          if (activeVersions.current[build.id] && activeVersions.current[build.id] !== build.assetVersion) {
            await localLoader.current.loadPlugin({ id: build.id, version: build.version, assetVersion: build.assetVersion, clientEntry: build.entries?.client, forceReload: true });
            activeVersions.current[build.id] = build.assetVersion!;
          }
        }
        setActiveLocalBuilds({ ...activeVersions.current });
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao procurar builds locais."); }
    finally { pollingLocalBuilds.current = false; }
  }, []);

  useEffect(() => {
    if (tab !== "manual") return;
    void detectLocalBuilds(true);
    const timer = window.setInterval(() => void detectLocalBuilds(true), 2000);
    return () => window.clearInterval(timer);
  }, [tab, detectLocalBuilds]);

  async function toggleLocalBuild(build: Manifest) {
    if (!localLoader.current || !build.assetVersion) return;
    setBusy(true); setError(""); setNotice("");
    try {
      if (activeVersions.current[build.id]) {
        await localLoader.current.unloadPlugin(build.id);
        delete activeVersions.current[build.id];
        setNotice(`${build.name} descarregado.`);
      } else {
        await localLoader.current.loadPlugin({ id: build.id, version: build.version, assetVersion: build.assetVersion, clientEntry: build.entries?.client });
        activeVersions.current[build.id] = build.assetVersion;
        setNotice(`${build.name} carregado na registry desta sessão.`);
      }
      setActiveLocalBuilds({ ...activeVersions.current });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Falha ao carregar build local."); }
    finally { setBusy(false); }
  }

  const tabs: Array<[Tab, string]> = [["explore", "Explorar"], ["installed", "Instalados"], ["manual", "Manual & Dev Local"]];
  return <main className="mx-auto w-full max-w-7xl space-y-6 p-4 md:p-8 text-secondary-pure">
    <header className="flex flex-wrap items-start justify-between gap-4"><div><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[.2em] text-accent-primary"><Blocks size={15}/> Loja de Sistemas</p><h1 className="text-3xl font-bold">Sistemas</h1><p className="mt-2 max-w-2xl text-sm text-secondary-muted">Descubra sistemas, gerencie extensões e configure conteúdo associado à sua biblioteca.</p></div><button onClick={() => void load()} className="inline-flex items-center gap-2 rounded border border-dominant-border px-3 py-2 text-sm hover:bg-dominant-container"><RefreshCw size={16}/> Atualizar</button></header>
    <nav className="flex gap-2 border-b border-dominant-border">{tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} className={`border-b-2 px-4 py-3 text-sm ${tab === id ? "border-accent-primary text-accent-primary" : "border-transparent text-secondary-muted hover:text-secondary-pure"}`}>{label}</button>)}</nav>
    {error && <div role="alert" className="rounded border border-red-500/40 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}{notice && <div role="status" className="rounded border border-emerald-500/40 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</div>}
    {tab === "explore" && <section className="space-y-4"><label className="flex max-w-xl items-center gap-2 rounded border border-dominant-border bg-dominant-deep px-3"><Search size={17} className="text-secondary-muted"/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nome ou tag" className="w-full bg-transparent py-3 text-sm outline-none"/></label><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{catalog.map((item) => { const manifest: Manifest = item.manifest ?? item; const current = installedById.get(manifest.id); const compatible = isSdkVersionCompatible(manifest.sdkVersion, LIBMORK_SDK_VERSION); return <article key={manifest.id} className="flex flex-col rounded-lg border border-dominant-border bg-dominant-deep p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{manifest.name}</h2><p className="mt-1 text-xs text-secondary-muted">{manifest.id} · v{manifest.version}</p></div><span className={`rounded px-2 py-1 text-xs ${compatible ? "bg-emerald-900/40 text-emerald-200" : "bg-amber-900/40 text-amber-200"}`}>{compatible ? "SDK compatível" : `SDK ${manifest.sdkVersion}`}</span></div><p className="my-4 line-clamp-3 text-sm text-secondary-muted">{manifest.description}</p><div className="mb-4 flex flex-wrap gap-2">{(manifest.categories ?? []).map((tag) => <span key={tag} className="rounded bg-dominant-container px-2 py-1 text-xs">{tag}</span>)}</div><div className="mt-auto flex items-center justify-between"><button onClick={() => setSelected(manifest)} className="text-sm text-accent-primary hover:underline">Detalhes</button><button disabled={!compatible || busy} onClick={() => void install({ url: item.packageUrl ?? item.downloadUrl, sha256: item.sha256 })} className="inline-flex items-center gap-2 rounded bg-accent-primary px-3 py-2 text-sm font-medium text-black disabled:opacity-50"><Download size={15}/>{current ? "Atualizar" : "Instalar"}</button></div></article>; })}{catalog.length === 0 && <p className="text-sm text-secondary-muted">Nenhum plugin no catálogo configurado.</p>}</div></section>}
    {tab === "installed" && <section className="grid gap-4 md:grid-cols-2">{installed.map((plugin) => <article key={plugin.id} className="rounded-lg border border-dominant-border bg-dominant-deep p-5"><div className="flex items-start justify-between"><div><h2 className="font-semibold">{plugin.manifest?.name ?? plugin.id}{plugin.isBuiltin && <span className="ml-2 rounded bg-dominant-container px-2 py-1 text-[10px] uppercase">integrado</span>}</h2><p className="mt-1 text-xs text-secondary-muted">{plugin.id} · v{plugin.version} · {plugin.enabled ? "Ativo" : "Desativado"}</p></div><Settings2 size={19} className="text-secondary-muted"/></div><p className="mt-3 text-sm text-secondary-muted">{plugin.manifest?.description ?? "Plugin Libmork"}</p><div className="mt-4 grid grid-cols-2 gap-2 text-xs text-secondary-muted"><span>{plugin.dependentCampaigns} campanha(s)</span><span>{plugin.dependentSheets} ficha(s)</span></div><div className="mt-4 space-y-2">{plugin.manifest?.documents?.map((doc) => <div key={doc.docKey} className="flex items-center justify-between rounded bg-dominant-container/60 px-3 py-2 text-xs"><span><BookOpen className="mr-2 inline" size={14}/>{doc.title}{doc.source.type === "user-slot" ? ` · ${doc.source.expectedEdition ?? "slot de PDF"}` : ""}</span>{doc.source.type === "user-slot" && <a href="/master/library" className="text-accent-primary hover:underline">Vincular PDF</a>}</div>)}</div><div className="mt-5 flex gap-2"><button disabled={busy || plugin.isBuiltin} onClick={() => void manage(plugin, "toggle")} className="rounded border border-dominant-border px-3 py-2 text-xs disabled:opacity-50">{plugin.enabled ? "Desativar" : "Ativar"}</button>{plugin.manifest?.compendiums?.length ? <a href="/master/library" className="inline-flex items-center gap-1 rounded border border-dominant-border px-3 py-2 text-xs"><BookOpen size={14}/> Compêndio</a> : null}<button disabled={busy || plugin.isBuiltin} onClick={() => void manage(plugin, "remove")} className="ml-auto inline-flex items-center gap-1 rounded border border-red-800 px-3 py-2 text-xs text-red-200 disabled:opacity-50"><Trash2 size={14}/> Remover</button></div></article>)}{installed.length === 0 && <p className="text-sm text-secondary-muted">Nenhum plugin instalado.</p>}</section>}
    {tab === "manual" && <section className="grid gap-5 lg:grid-cols-2"><article className="space-y-4 rounded-lg border border-dominant-border bg-dominant-deep p-5"><h2 className="flex items-center gap-2 font-semibold"><ExternalLink size={18}/> Instalar por URL</h2><p className="text-sm text-secondary-muted">Use o endereço HTTPS de um pacote `.lmpkg` ou `.zip` publicado em uma release.</p><input value={packageUrl} onChange={(event) => setPackageUrl(event.target.value)} placeholder="https://…/system.lmpkg" className="w-full rounded border border-dominant-border bg-dominant-container px-3 py-2 text-sm"/><button disabled={busy || !packageUrl} onClick={() => void install({ url: packageUrl, sha256: sha256 || undefined })} className="rounded bg-accent-primary px-4 py-2 text-sm font-medium text-black disabled:opacity-50"><Download className="mr-2 inline" size={15}/>Instalar pacote</button></article><article className="space-y-4 rounded-lg border border-dominant-border bg-dominant-deep p-5"><h2 className="flex items-center gap-2 font-semibold"><UploadCloud size={18}/> Pacote offline</h2><label className="flex cursor-pointer items-center gap-3 rounded border border-dashed border-dominant-border p-5 text-sm text-secondary-muted"><FileUp size={20}/><span>{upload?.name ?? "Selecione um arquivo .lmpkg ou .zip"}</span><input type="file" accept=".lmpkg,.zip,application/zip" className="sr-only" onChange={(event) => setUpload(event.target.files?.[0] ?? null)}/></label><input value={sha256} onChange={(event) => setSha256(event.target.value)} placeholder="SHA-256 esperado (opcional)" className="w-full rounded border border-dominant-border bg-dominant-container px-3 py-2 text-sm"/><button disabled={busy || !upload} onClick={() => upload && void install(undefined, upload)} className="rounded bg-accent-primary px-4 py-2 text-sm font-medium text-black disabled:opacity-50"><Package className="mr-2 inline" size={15}/>Instalar arquivo</button></article><article className="space-y-3 rounded-lg border border-dominant-border bg-dominant-deep p-5 lg:col-span-2"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Desenvolvimento local</h2><button onClick={() => void detectLocalBuilds()} className="rounded border border-dominant-border px-3 py-2 text-xs">Verificar agora</button></div><p className="text-sm text-secondary-muted">Configure `LIBMORK_LOCAL_PLUGINS_DIR` no servidor e rode `libmork-plugin dev` no projeto. Esta página detecta alterações a cada 2 segundos enquanto estiver aberta e atualiza módulos ESM com URL baseada no conteúdo, sem rebuild do host.</p><pre className="overflow-x-auto rounded bg-black/30 p-3 text-xs text-secondary-muted">LIBMORK_LOCAL_PLUGINS_DIR=/app/local-plugins<br/>npx libmork-plugin dev</pre>{localBuilds.map((build) => <div key={build.id} className="flex items-center justify-between rounded bg-dominant-container p-3 text-sm"><span>{build.name} · {build.id} · v{build.version}</span><span className="flex items-center gap-3"><span className="text-emerald-200">{activeLocalBuilds[build.id] ? "Carregado" : "Pronto"}</span><button disabled={busy} onClick={() => void toggleLocalBuild(build)} className="rounded border border-dominant-border px-3 py-1 text-xs">{activeLocalBuilds[build.id] ? "Descarregar" : "Carregar"}</button></span></div>)}{localBuilds.length === 0 && <p className="text-sm text-secondary-muted">Nenhum build local compatível encontrado.</p>}<a href="https://github.com/joaoSilva240/libmork/tree/main/packages/plugin-kit" className="inline-flex items-center gap-2 text-sm text-accent-primary hover:underline"><ExternalLink size={14}/> Guia do plugin-kit</a></article></section>}
    {busy && <p className="flex items-center gap-2 text-xs text-secondary-muted"><LoaderCircle size={14} className="animate-spin"/> Processando…</p>}
    {selected && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setSelected(null)}><section role="dialog" aria-modal="true" aria-label={`Detalhes de ${selected.name}`} onClick={(event) => event.stopPropagation()} className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-dominant-border bg-dominant-deep p-6"><div className="flex justify-between"><div><h2 className="text-xl font-bold">{selected.name}</h2><p className="text-xs text-secondary-muted">{selected.id} · v{selected.version} · SDK {selected.sdkVersion}</p></div><button onClick={() => setSelected(null)} aria-label="Fechar">×</button></div><p className="my-4 text-sm text-secondary-muted">{selected.description}</p><h3 className="mb-2 text-sm font-semibold">Permissões</h3><div className="mb-4 flex flex-wrap gap-2">{(selected.permissions ?? []).map((permission) => <span key={permission} className="rounded bg-dominant-container px-2 py-1 text-xs">{permission}</span>)}</div><h3 className="mb-2 text-sm font-semibold">Coleções da Biblioteca</h3><p className="mb-4 text-sm text-secondary-muted">{(selected.compendiums ?? []).map((c) => c.label).join(", ") || "Nenhuma coleção declarada."}</p><h3 className="mb-2 text-sm font-semibold">Documentos e slots de PDF</h3><p className="mb-4 text-sm text-secondary-muted">{(selected.documents ?? []).map((doc) => `${doc.title} (${doc.source.type})`).join(", ") || "Nenhum documento declarado."}</p><h3 className="mb-2 text-sm font-semibold">Changelog</h3><p className="mb-5 whitespace-pre-wrap text-sm text-secondary-muted">{selected.changelog || "Consulte a release do autor."}</p><button disabled={busy || !isSdkVersionCompatible(selected.sdkVersion, LIBMORK_SDK_VERSION)} onClick={() => { const entry = catalog.find((item) => (item.manifest ?? item).id === selected.id); void install({ url: entry?.packageUrl ?? entry?.downloadUrl, sha256: entry?.sha256 }); }} className="rounded bg-accent-primary px-4 py-2 text-sm font-medium text-black disabled:opacity-50"><Check className="mr-2 inline" size={15}/>{installedById.has(selected.id) ? "Atualizar" : "Instalar"}</button></section></div>}
  </main>;
}
