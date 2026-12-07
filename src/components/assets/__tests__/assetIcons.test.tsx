import { existsSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ATTRIBUTES } from "@/lib/utils/constants";
import { COIN_KEYS } from "@/lib/currency";
import {
  COIN_ICONS,
  LIBMORK_ATTRIBUTE_ICONS,
  LmAttrCarismaIcon,
  LmAttrConstituicaoIcon,
  LmAttrDestrezaIcon,
  LmAttrForcaIcon,
  LmAttrInteligenciaIcon,
  LmAttrSabedoriaIcon,
  LmAttrSorteIcon,
  LmAttributeIcon,
  LmCoinBronzeIcon,
  LmCoinDiamanteIcon,
  LmCoinOuroIcon,
  LmCoinPlatinaIcon,
  LmCoinPrataIcon,
  LmNavCampanhasIcon,
  LmNavChatIcon,
  LmNavConfiguracoesIcon,
  LmNavMeusPersonagensIcon,
  LmNavRiquezasIcon,
  PF2E_ATTRIBUTE_ICONS,
} from "../index";

const PUBLIC_DIR = path.resolve(process.cwd(), "public");

function sourcesOf(element: React.ReactElement) {
  const { container } = render(element);
  return Array.from(container.querySelectorAll("img")).map((image) => image.getAttribute("src"));
}

describe("ícones de atributo", () => {
  it.each([
    [LmAttrForcaIcon, "forca"],
    [LmAttrDestrezaIcon, "destreza"],
    [LmAttrConstituicaoIcon, "constituicao"],
    [LmAttrInteligenciaIcon, "inteligencia"],
    [LmAttrSabedoriaIcon, "sabedoria"],
    [LmAttrCarismaIcon, "carisma"],
    [LmAttrSorteIcon, "sorte"],
  ])("carrega as duas variantes de %s", (Icon, name) => {
    expect(sourcesOf(<Icon />)).toEqual([
      `/assets/libmork/atributos/${name}/branco.png`,
      `/assets/libmork/atributos/${name}/preto.png`,
    ]);
  });

  it("mapeia todos os atributos do Libmork", () => {
    expect(Object.keys(LIBMORK_ATTRIBUTE_ICONS).sort()).toEqual([...ATTRIBUTES].sort());
  });

  it("usa constituição para vigor e carisma para empatia", () => {
    expect(sourcesOf(<LmAttributeIcon attribute="vigor" />)).toEqual([
      "/assets/libmork/atributos/constituicao/branco.png",
      "/assets/libmork/atributos/constituicao/preto.png",
    ]);
    expect(sourcesOf(<LmAttributeIcon attribute="empatia" />)).toEqual([
      "/assets/libmork/atributos/carisma/branco.png",
      "/assets/libmork/atributos/carisma/preto.png",
    ]);
  });

  it("expõe os nomes canônicos do Pathfinder", () => {
    expect(Object.keys(PF2E_ATTRIBUTE_ICONS).sort()).toEqual([
      "carisma",
      "constituicao",
      "destreza",
      "forca",
      "inteligencia",
      "sabedoria",
    ]);
  });
});

describe("ícones de moeda", () => {
  it.each([
    [LmCoinDiamanteIcon, "diamante"],
    [LmCoinPlatinaIcon, "platina"],
    [LmCoinOuroIcon, "ouro"],
    [LmCoinPrataIcon, "prata"],
    [LmCoinBronzeIcon, "bronze"],
  ])("carrega as duas variantes de %s", (Icon, name) => {
    expect(sourcesOf(<Icon />)).toEqual([
      `/assets/libmork/moedas/${name}/branco.png`,
      `/assets/libmork/moedas/${name}/preto.png`,
    ]);
  });

  it("cobre todas as moedas do sistema", () => {
    expect(Object.keys(COIN_ICONS).sort()).toEqual([...COIN_KEYS].sort());
  });
});

describe("ícones de navegação", () => {
  it.each([
    [LmNavMeusPersonagensIcon, "meus-personagens"],
    [LmNavCampanhasIcon, "campanhas"],
    [LmNavChatIcon, "chat"],
    [LmNavRiquezasIcon, "riquezas-gerais"],
    [LmNavConfiguracoesIcon, "configuracoes"],
  ])("carrega as duas variantes de %s", (Icon, name) => {
    expect(sourcesOf(<Icon />)).toEqual([
      `/assets/libmork/navegacao/${name}/branco.png`,
      `/assets/libmork/navegacao/${name}/preto.png`,
    ]);
  });
});

describe("assets em public/", () => {
  const symbols = [
    ...["forca", "destreza", "constituicao", "inteligencia", "sabedoria", "carisma", "sorte"].map(
      (name) => `atributos/${name}`,
    ),
    ...["diamante", "platina", "ouro", "prata", "bronze"].map((name) => `moedas/${name}`),
    ...["meus-personagens", "campanhas", "chat", "riquezas-gerais", "configuracoes"].map(
      (name) => `navegacao/${name}`,
    ),
  ];

  it.each(symbols)("existe nas duas variantes: %s", (symbol) => {
    for (const variant of ["branco", "preto"]) {
      expect(
        existsSync(path.join(PUBLIC_DIR, "assets/libmork", symbol, `${variant}.png`)),
        `faltando: ${symbol}/${variant}.png`,
      ).toBe(true);
    }
  });
});
