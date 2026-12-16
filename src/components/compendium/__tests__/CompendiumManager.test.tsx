import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CompendiumManager } from "../CompendiumManager";
describe("CompendiumManager", () => { it("renders compendium search and scope controls", () => { vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ data: [] }) })); render(<CompendiumManager systemId="libmork" />); expect(screen.getByLabelText("Buscar")).toBeInTheDocument(); expect(screen.getByLabelText("Escopo")).toBeInTheDocument(); vi.unstubAllGlobals(); }); });
