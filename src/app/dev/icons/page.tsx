import type { ComponentType } from "react";
import { notFound } from "next/navigation";
import { LM_ICONS, type LmIconName } from "@/components/icons";
import {
  LIBMORK_ATTRIBUTE_ICONS,
  LmAssetIcon,
  LmNavCampanhasIcon,
  LmNavChatIcon,
  LmNavConfiguracoesIcon,
  LmNavMeusPersonagensIcon,
  LmNavRiquezasIcon,
  PF2E_ATTRIBUTE_ICONS,
  COIN_ICONS,
  type LmAssetIconProps,
} from "@/components/assets";

const SIZES = [16, 20, 24, 32, 48];

const NAV_ICONS: [string, ComponentType<LmAssetIconProps>][] = [
  ["meus-personagens", LmNavMeusPersonagensIcon],
  ["campanhas", LmNavCampanhasIcon],
  ["chat", LmNavChatIcon],
  ["riquezas-gerais", LmNavRiquezasIcon],
  ["configuracoes", LmNavConfiguracoesIcon],
];

function AssetGrid({
  title,
  entries,
}: {
  title: string;
  entries: [string, ComponentType<LmAssetIconProps>][];
}) {
  return (
    <section className="mt-10">
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map(([name, Icon]) => (
          <li key={name} className="rounded-lg border border-dominant-border p-4">
            <p className="text-sm text-secondary-muted">{name}</p>
            <div className="mt-3 flex items-end gap-4">
              {SIZES.map((size) => (
                <span key={size} className="flex flex-col items-center gap-1">
                  <Icon size={size} />
                  <span className="text-xs text-secondary-muted">{size}</span>
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function IconsGalleryPage() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main className="min-h-dvh bg-dominant-deep p-8 text-secondary-pure">
      <h1 className="text-2xl font-semibold">Galeria de ícones Libmork</h1>
      <p className="mt-1 text-sm text-secondary-muted">
        21 símbolos SVG da prancha Monochrome Grimdark e 17 símbolos em PNG com variante branca
        (temas escuros) e preta (temas claros), em 16, 20, 24, 32 e 48px.
      </p>

      <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {(Object.keys(LM_ICONS) as LmIconName[]).map((name) => {
          const Icon = LM_ICONS[name];
          return (
            <li key={name} className="rounded-lg border border-dominant-border p-4">
              <p className="text-sm text-secondary-muted">{name}</p>
              <div className="mt-3 flex items-end gap-4">
                {SIZES.map((size) => (
                  <span key={size} className="flex flex-col items-center gap-1">
                    <Icon size={size} />
                    <span className="text-xs text-secondary-muted">{size}</span>
                  </span>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      <AssetGrid title="Atributos — Libmork" entries={Object.entries(LIBMORK_ATTRIBUTE_ICONS)} />
      <AssetGrid title="Atributos — Pathfinder" entries={Object.entries(PF2E_ATTRIBUTE_ICONS)} />
      <AssetGrid title="Moedas" entries={Object.entries(COIN_ICONS)} />
      <AssetGrid title="Navegação" entries={NAV_ICONS} />

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Contraste das variantes</h2>
        <p className="mt-1 text-sm text-secondary-muted">
          A troca é feita por CSS a partir de <code>data-theme-mode</code>; abaixo as duas variantes
          lado a lado sobre fundo escuro e claro.
        </p>
        <div className="mt-4 flex flex-wrap gap-4">
          {["moedas/ouro", "atributos/forca", "navegacao/campanhas"].map((name) => (
            <div key={name} className="rounded-lg border border-dominant-border p-4">
              <p className="text-sm text-secondary-muted">{name}</p>
              <div className="mt-3 flex gap-3">
                <span className="rounded bg-black p-3">
                  <img
                    src={`/assets/libmork/${name}/branco.png`}
                    alt=""
                    aria-hidden="true"
                    width={48}
                    height={48}
                  />
                </span>
                <span className="rounded bg-white p-3">
                  <img
                    src={`/assets/libmork/${name}/preto.png`}
                    alt=""
                    aria-hidden="true"
                    width={48}
                    height={48}
                  />
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Componente base</h2>
        <p className="mt-1 text-sm text-secondary-muted">
          <code>LmAssetIcon</code> com título acessível.
        </p>
        <div className="mt-3 flex items-center gap-3">
          <LmAssetIcon name="moedas/diamante" size={32} title="Moeda de diamante" />
          <span className="text-sm">Moeda de diamante</span>
        </div>
      </section>
    </main>
  );
}
