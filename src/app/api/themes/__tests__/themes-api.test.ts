import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { themes } from "@/lib/theme";

vi.mock("@/lib/auth/session", () => ({
  requireAuth: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("@/lib/server/theme-service", async () => {
  const actual = await vi.importActual<typeof import("@/lib/server/theme-service")>(
    "@/lib/server/theme-service",
  );
  return {
    ...actual,
    listAvailableThemes: vi.fn(),
    createUserTheme: vi.fn(),
    getThemeByIdForUser: vi.fn(),
    updateUserTheme: vi.fn(),
    deleteUserTheme: vi.fn(),
    getUserThemePreferences: vi.fn(),
    saveUserThemePreferences: vi.fn(),
  };
});

import { GET as listThemesHandler, POST as createThemeHandler } from "../route";
import {
  DELETE as deleteThemeHandler,
  GET as getThemeHandler,
  PATCH as patchThemeHandler,
} from "../[themeId]/route";
import {
  GET as getPreferencesHandler,
  PUT as putPreferencesHandler,
} from "../preferences/route";

const { requireAuth } = await import("@/lib/auth/session");
const {
  ThemeServiceError,
  listAvailableThemes,
  createUserTheme,
  getThemeByIdForUser,
  updateUserTheme,
  deleteUserTheme,
  getUserThemePreferences,
  saveUserThemePreferences,
} = await import("@/lib/server/theme-service");

const USER_ID = "11111111-1111-4111-8111-111111111111";

describe("REST APIs /api/themes & /api/themes/preferences (#120)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("GET & POST /api/themes", () => {
    it("GET lista temas com filtros ?target e ?systemId", async () => {
      vi.mocked(requireAuth).mockResolvedValue({ user: { id: USER_ID } } as never);
      vi.mocked(listAvailableThemes).mockResolvedValue({
        themes: [themes["vault-tec"]],
        source: "mongodb",
      });

      const req = new NextRequest("http://localhost/api/themes?target=shield&systemId=fallout_2d20");
      const res = await listThemesHandler(req);
      expect(res.status).toBe(200);

      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.data).toHaveLength(1);
      expect(json.meta).toEqual({ source: "mongodb", count: 1 });
      expect(listAvailableThemes).toHaveBeenCalledWith({
        target: "shield",
        systemId: "fallout_2d20",
        userId: USER_ID,
      });
    });

    it("GET rejeita ?target inválido com 400", async () => {
      const req = new NextRequest("http://localhost/api/themes?target=invalid");
      const res = await listThemesHandler(req);
      expect(res.status).toBe(400);
    });

    it("POST exige autenticação (401) e cria tema customizado (201)", async () => {
      vi.mocked(requireAuth).mockResolvedValueOnce(null as never);
      const unauthReq = new NextRequest("http://localhost/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Sem Sessão" }),
      });
      const unauthRes = await createThemeHandler(unauthReq);
      expect(unauthRes.status).toBe(401);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      const createdTheme = {
        ...themes["crimson-dark"],
        name: "user:11111111:meu-tema",
        label: "Meu Tema",
        origin: "user" as const,
        ownerId: USER_ID,
      };
      vi.mocked(createUserTheme).mockResolvedValueOnce(createdTheme);

      const authReq = new NextRequest("http://localhost/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Meu Tema" }),
      });
      const authRes = await createThemeHandler(authReq);
      expect(authRes.status).toBe(201);
      const json = await authRes.json();
      expect(json.success).toBe(true);
      expect(json.data.name).toBe("user:11111111:meu-tema");
    });

    it("POST propaga erro 400 de contraste WCAG AAA do serviço", async () => {
      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(createUserTheme).mockRejectedValueOnce(
        new ThemeServiceError("Contraste insuficiente", 400, "CONTRAST_ERROR"),
      );

      const req = new NextRequest("http://localhost/api/themes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Baixo Contraste" }),
      });
      const res = await createThemeHandler(req);
      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.code).toBe("CONTRAST_ERROR");
    });
  });

  describe("GET, PATCH & DELETE /api/themes/[themeId]", () => {
    it("GET decodifica themeId com ':' e retorna 404 quando não encontrado", async () => {
      vi.mocked(requireAuth).mockResolvedValue(null as never);
      vi.mocked(getThemeByIdForUser).mockResolvedValueOnce({
        ...themes["vault-tec"],
        name: "plugin:fallout_2d20:pipboy",
      });

      const okRes = await getThemeHandler(
        new NextRequest("http://localhost/api/themes/plugin%3Afallout_2d20%3Apipboy"),
        { params: Promise.resolve({ themeId: "plugin%3Afallout_2d20%3Apipboy" }) },
      );
      expect(okRes.status).toBe(200);
      expect(getThemeByIdForUser).toHaveBeenCalledWith("plugin:fallout_2d20:pipboy", null);

      vi.mocked(getThemeByIdForUser).mockResolvedValueOnce(null);
      const notFoundRes = await getThemeHandler(new NextRequest("http://localhost/api/themes/nope"), {
        params: Promise.resolve({ themeId: "nope" }),
      });
      expect(notFoundRes.status).toBe(404);
    });

    it("PATCH exige sessão, bloqueia temas core/plugin (403) e atualiza tema do usuário (200)", async () => {
      vi.mocked(requireAuth).mockResolvedValueOnce(null as never);
      const unauth = await patchThemeHandler(
        new NextRequest("http://localhost/api/themes/user:1:a", {
          method: "PATCH",
          body: JSON.stringify({ name: "X" }),
        }),
        { params: Promise.resolve({ themeId: "user:1:a" }) },
      );
      expect(unauth.status).toBe(401);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(updateUserTheme).mockRejectedValueOnce(
        new ThemeServiceError("Imutável", 403, "IMMUTABLE_THEME"),
      );
      const forbidden = await patchThemeHandler(
        new NextRequest("http://localhost/api/themes/default-dark", {
          method: "PATCH",
          body: JSON.stringify({ name: "Hack" }),
        }),
        { params: Promise.resolve({ themeId: "default-dark" }) },
      );
      expect(forbidden.status).toBe(403);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(updateUserTheme).mockResolvedValueOnce({
        ...themes["crimson-dark"],
        name: "user:11111111:custom",
        label: "Atualizado",
      });
      const ok = await patchThemeHandler(
        new NextRequest("http://localhost/api/themes/user:11111111:custom", {
          method: "PATCH",
          body: JSON.stringify({ name: "Atualizado" }),
        }),
        { params: Promise.resolve({ themeId: "user:11111111:custom" }) },
      );
      expect(ok.status).toBe(200);
      expect((await ok.json()).data.label).toBe("Atualizado");
    });

    it("DELETE exige sessão e remove tema próprio com 200", async () => {
      vi.mocked(requireAuth).mockResolvedValueOnce(null as never);
      const unauth = await deleteThemeHandler(
        new NextRequest("http://localhost/api/themes/user:1:a", { method: "DELETE" }),
        { params: Promise.resolve({ themeId: "user:1:a" }) },
      );
      expect(unauth.status).toBe(401);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(deleteUserTheme).mockResolvedValueOnce({
        deleted: true,
        themeId: "user:11111111:custom",
      });
      const ok = await deleteThemeHandler(
        new NextRequest("http://localhost/api/themes/user:11111111:custom", { method: "DELETE" }),
        { params: Promise.resolve({ themeId: "user:11111111:custom" }) },
      );
      expect(ok.status).toBe(200);
      expect((await ok.json()).data).toEqual({
        deleted: true,
        themeId: "user:11111111:custom",
      });
    });
  });

  describe("GET & PUT /api/themes/preferences", () => {
    it("exige autenticação e sincroniza preferências com meta.persisted", async () => {
      vi.mocked(requireAuth).mockResolvedValueOnce(null as never);
      const unauthGet = await getPreferencesHandler();
      expect(unauthGet.status).toBe(401);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(getUserThemePreferences).mockResolvedValueOnce({
        preferences: {
          themeId: "emerald-dark",
          sheetThemeId: "plugin:fallout_2d20:pipboy",
          shieldThemeId: "vault-tec",
          shieldConfigByCampaign: {},
          customOverrides: {},
          updatedAt: "2026-12-15T12:00:00.000Z",
        },
        persisted: true,
      });

      const okGet = await getPreferencesHandler();
      expect(okGet.status).toBe(200);
      const getJson = await okGet.json();
      expect(getJson.data.themeId).toBe("emerald-dark");
      expect(getJson.meta.persisted).toBe(true);

      vi.mocked(requireAuth).mockResolvedValueOnce({ user: { id: USER_ID } } as never);
      vi.mocked(saveUserThemePreferences).mockResolvedValueOnce({
        preferences: {
          themeId: "amber-dark",
          sheetThemeId: null,
          shieldThemeId: null,
          shieldConfigByCampaign: {},
          customOverrides: {},
          updatedAt: null,
        },
        persisted: false,
      });

      const okPut = await putPreferencesHandler(
        new NextRequest("http://localhost/api/themes/preferences", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ themeId: "amber-dark" }),
        }),
      );
      expect(okPut.status).toBe(200);
      const putJson = await okPut.json();
      expect(putJson.data.themeId).toBe("amber-dark");
      expect(putJson.meta.persisted).toBe(false);
    });
  });
});
