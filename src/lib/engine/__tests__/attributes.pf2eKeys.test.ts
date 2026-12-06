// =============================================================================
// Libmork — Testes: normalização de atributos com chaves canônicas do PF2e
// =============================================================================

import { describe, it, expect } from "vitest";
import { normalizeAttributeMap } from "../attributes";
import { ATTRIBUTE_BASE_VALUE } from "@/lib/utils/constants";

describe("normalizeAttributeMap — chaves canônicas do Pathfinder 2e", () => {
  it("lê os seis atributos canônicos do PF2e e mapeia para os do Libmork", () => {
    const normalized = normalizeAttributeMap({
      strength: 16,
      dexterity: 14,
      constitution: 12,
      intelligence: 10,
      wisdom: 12,
      charisma: 8,
    });

    expect(normalized).toEqual({
      forca: 16,
      destreza: 14,
      vigor: 12,
      inteligencia: 10,
      empatia: 12,
      sorte: 8,
    });
  });

  it("mantém as chaves do Libmork quando elas estão presentes", () => {
    const normalized = normalizeAttributeMap({
      forca: 18,
      destreza: 12,
      vigor: 14,
      inteligencia: 10,
      empatia: 8,
      sorte: 13,
    });

    expect(normalized).toEqual({
      forca: 18,
      destreza: 12,
      vigor: 14,
      inteligencia: 10,
      empatia: 8,
      sorte: 13,
    });
  });

  it("prioriza a chave do Libmork quando as duas formas vêm juntas", () => {
    const normalized = normalizeAttributeMap({
      forca: 15,
      strength: 20,
    });

    expect(normalized.forca).toBe(15);
  });

  it("usa o valor base quando nenhum atributo é informado", () => {
    const normalized = normalizeAttributeMap({});

    expect(normalized).toEqual({
      forca: ATTRIBUTE_BASE_VALUE,
      destreza: ATTRIBUTE_BASE_VALUE,
      vigor: ATTRIBUTE_BASE_VALUE,
      inteligencia: ATTRIBUTE_BASE_VALUE,
      empatia: ATTRIBUTE_BASE_VALUE,
      sorte: ATTRIBUTE_BASE_VALUE,
    });
  });
});
