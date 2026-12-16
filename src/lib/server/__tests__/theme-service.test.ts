import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockDb } from "@/lib/persistence/__tests__/mock-db";
import { MONGO_COLLECTIONS, type ThemeDocument, type UserPreferencesDocument } from "@/lib/persistence/types";
import { registerDynamicTheme, resetDynamicThemes, themes } from "@/lib/theme";

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  ThemeServiceError,
  createUserTheme,
  deleteUserTheme,
  getThemeByIdForUser,
  getUserThemePreferences,
  listAvailableThemes,
  resetThemeSeedState,
  saveUserThemePreferences,
  seedCoreThemesIfNeeded,
  updateUserTheme,
} from "../theme-service";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "22222222-2222-4222-8222-222222222222";

const validCustomPayload = {
  themeId: "blood-moon",
  name: "Lua Carmesim Custom",
  description: "Tema customizado com contraste AAA",
  target: "both" as const,
  mode: "dark" as const,
  colors: themes["crimson-dark"].colors,
  fonts: {
    heading: themes["crimson-dark"].fonts.heading,
    body: themes["crimson-dark"].fonts.body,
    headingId: "cinzel-decorative",
    bodyId: "cinzel",
  },
  ui: {
    borderRadius: "md" as const,
    textScale: "md" as const,
    iconScale: "md" as const,
  },
};

describe("server/theme-service (#120)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetThemeSeedState();
    resetDynamicThemes();
  });

  describe("seedCoreThemesIfNeeded", () => {
    it("executa seed idempotente dos 12 temas core quando MongoDB está configurado", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);

      col.findOneAndUpdate.mockImplementation(async (_filter, update: { $set: ThemeDocument }) => ({
        ...update.$set,
        _id: "mock-id",
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const result = await seedCoreThemesIfNeeded({ db, mongoConfigured: true });

      expect(result).toEqual({ seeded: true, count: 12, source: "mongodb" });
      expect(col.findOneAndUpdate).toHaveBeenCalledTimes(12);
    });

    it("degrada com segurança para memória quando MONGODB_URI não está configurado", async () => {
      const result = await seedCoreThemesIfNeeded({ mongoConfigured: false });
      expect(result).toEqual({ seeded: false, count: 0, source: "memory" });
    });

    it("degrada com segurança quando MongoDB falha durante o seed", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);
      col.findOneAndUpdate.mockRejectedValue(new Error("Mongo connection failed"));

      const result = await seedCoreThemesIfNeeded({ db, mongoConfigured: true });
      expect(result).toEqual({ seeded: false, count: 0, source: "memory" });
    });
  });

  describe("listAvailableThemes & getThemeByIdForUser", () => {
    it("lista temas em memória quando MongoDB não está configurado e aplica filtros", async () => {
      registerDynamicTheme({
        ...themes["vault-tec"],
        name: "plugin:fallout_2d20:pipboy",
        label: "Pip-Boy",
        origin: "plugin",
        systemId: "fallout_2d20",
        target: "sheet",
      });

      const sheetResult = await listAvailableThemes(
        { target: "sheet", systemId: "fallout_2d20" },
        { mongoConfigured: false },
      );

      expect(sheetResult.source).toBe("memory");
      expect(sheetResult.themes.map((t) => t.name)).toEqual(["plugin:fallout_2d20:pipboy"]);

      const shieldResult = await listAvailableThemes(
        { target: "shield", systemId: "fallout_2d20" },
        { mongoConfigured: false },
      );
      expect(shieldResult.themes).toHaveLength(0);
    });

    it("combina core + plugins + temas próprios no MongoDB ocultando temas de outros usuários", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);
      col.findOneAndUpdate.mockImplementation(async (_filter, update: { $set: ThemeDocument }) => ({
        ...update.$set,
        _id: "seed-id",
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const now = new Date();
      const pluginDoc: ThemeDocument = {
        _id: "plugin-doc",
        themeId: "plugin:fallout_2d20:pipboy",
        name: "Pip-Boy Sheet",
        systemId: "fallout_2d20",
        target: "sheet",
        mode: "dark",
        colors: themes["emerald-dark"].colors,
        fonts: themes["emerald-dark"].fonts,
        scopeClass: "theme-pipboy",
        origin: "plugin",
        ownerId: null,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const userADoc: ThemeDocument = {
        _id: "user-a-doc",
        themeId: "user:11111111:blood-moon",
        name: "Meu Tema",
        systemId: null,
        target: "both",
        mode: "dark",
        colors: themes["crimson-dark"].colors,
        fonts: themes["crimson-dark"].fonts,
        scopeClass: null,
        origin: "user",
        ownerId: USER_A,
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const userBDoc: ThemeDocument = {
        ...userADoc,
        _id: "user-b-doc",
        themeId: "user:22222222:secret",
        name: "Tema Secreto B",
        ownerId: USER_B,
      };

      col._cursor.toArray.mockResolvedValueOnce([pluginDoc, userADoc, userBDoc]);

      const result = await listAvailableThemes(
        { target: "sheet", userId: USER_A },
        { db, mongoConfigured: true },
      );

      expect(result.source).toBe("mongodb");
      const ids = result.themes.map((t) => t.name);
      expect(ids).toContain("default-dark");
      expect(ids).toContain("plugin:fallout_2d20:pipboy");
      expect(ids).toContain("user:11111111:blood-moon");
      expect(ids).not.toContain("user:22222222:secret");

      col.findOne.mockResolvedValueOnce(userBDoc);
      await expect(
        getThemeByIdForUser("user:22222222:secret", USER_A, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });
    });
  });

  describe("CRUD de temas customizados do usuário", () => {
    it("rejeita criação quando MongoDB não está configurado", async () => {
      await expect(
        createUserTheme(USER_A, validCustomPayload, { mongoConfigured: false }),
      ).rejects.toMatchObject({ status: 503, code: "MONGO_NOT_CONFIGURED" });
    });

    it("valida schema Zod v4 e contraste WCAG AAA na criação", async () => {
      const { db } = createMockDb();

      await expect(
        createUserTheme(USER_A, { name: "A" }, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

      const lowContrastPayload = {
        ...validCustomPayload,
        colors: {
          ...validCustomPayload.colors,
          dominant: {
            ...validCustomPayload.colors.dominant,
            deep: "#777777",
          },
          secondary: {
            ...validCustomPayload.colors.secondary,
            pure: "#888888",
            offwhite: "#888888",
          },
        },
      };

      await expect(
        createUserTheme(USER_A, lowContrastPayload, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 400, code: "CONTRAST_ERROR" });
    });

    it("cria, atualiza e remove tema customizado pertencente ao usuário", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);

      col.findOne.mockResolvedValueOnce(null);
      col.findOneAndUpdate.mockImplementationOnce(
        async (_filter, update: { $set: ThemeDocument }) => ({
          ...update.$set,
          _id: "custom-1",
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      const created = await createUserTheme(USER_A, validCustomPayload, { db, mongoConfigured: true });
      expect(created.name).toBe("user:11111111:blood-moon");
      expect(created.origin).toBe("user");
      expect(created.ownerId).toBe(USER_A);

      // Conflito se tentar criar mesmo ID novamente
      col.findOne.mockResolvedValueOnce({
        _id: "custom-1",
        themeId: "user:11111111:blood-moon",
      });
      await expect(
        createUserTheme(USER_A, validCustomPayload, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 409, code: "CONFLICT" });

      // Update
      const existingDoc: ThemeDocument = {
        _id: "custom-1",
        themeId: "user:11111111:blood-moon",
        name: "Lua Carmesim Custom",
        description: "Desc",
        systemId: null,
        target: "both",
        mode: "dark",
        colors: themes["crimson-dark"].colors,
        fonts: themes["crimson-dark"].fonts,
        scopeClass: null,
        origin: "user",
        ownerId: USER_A,
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      col.findOne.mockResolvedValueOnce(existingDoc);
      col.findOneAndUpdate.mockImplementationOnce(
        async (_filter, update: { $set: ThemeDocument }) => ({
          ...update.$set,
          _id: "custom-1",
          createdAt: existingDoc.createdAt,
          updatedAt: new Date(),
        }),
      );

      const updated = await updateUserTheme(
        "user:11111111:blood-moon",
        USER_A,
        { name: "Lua Carmesim v2" },
        { db, mongoConfigured: true },
      );
      expect(updated.label).toBe("Lua Carmesim v2");
      expect(updated.version).toBe(2);

      // Delete
      col.findOne.mockResolvedValueOnce(existingDoc);
      col.deleteOne.mockResolvedValueOnce({ acknowledged: true, deletedCount: 1 });

      const deleted = await deleteUserTheme("user:11111111:blood-moon", USER_A, {
        db,
        mongoConfigured: true,
      });
      expect(deleted).toEqual({ deleted: true, themeId: "user:11111111:blood-moon" });
    });

    it("impede edição e remoção de temas core, plugin ou de outro usuário", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<ThemeDocument>(MONGO_COLLECTIONS.THEMES);

      const coreDoc: ThemeDocument = {
        _id: "core-1",
        themeId: "default-dark",
        name: "Roxo Abissal",
        systemId: null,
        target: "both",
        mode: "dark",
        colors: themes["default-dark"].colors,
        fonts: themes["default-dark"].fonts,
        scopeClass: null,
        origin: "core",
        ownerId: null,
        version: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      col.findOne.mockResolvedValueOnce(coreDoc);
      await expect(
        updateUserTheme("default-dark", USER_A, { name: "Hack" }, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 403, code: "IMMUTABLE_THEME" });

      col.findOne.mockResolvedValueOnce({
        ...coreDoc,
        themeId: "plugin:fallout_2d20:pipboy",
        origin: "plugin",
      });
      await expect(
        deleteUserTheme("plugin:fallout_2d20:pipboy", USER_A, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 403, code: "IMMUTABLE_THEME" });

      col.findOne.mockResolvedValueOnce({
        ...coreDoc,
        themeId: "user:22222222:other",
        origin: "user",
        ownerId: USER_B,
      });
      await expect(
        deleteUserTheme("user:22222222:other", USER_A, { db, mongoConfigured: true }),
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

      col.findOne.mockResolvedValueOnce(null);
      await expect(
        deleteUserTheme("user:11111111:missing", USER_A, { db, mongoConfigured: true }),
      ).rejects.toBeInstanceOf(ThemeServiceError);
    });
  });

  describe("getUserThemePreferences & saveUserThemePreferences", () => {
    it("degrada com segurança quando MongoDB não está configurado mas ainda valida Zod", async () => {
      const readFallback = await getUserThemePreferences(USER_A, { mongoConfigured: false });
      expect(readFallback.persisted).toBe(false);
      expect(readFallback.preferences.themeId).toBe("default-dark");

      const saveFallback = await saveUserThemePreferences(
        USER_A,
        { themeId: "crimson-dark", ui: { borderRadius: "none" } },
        { mongoConfigured: false },
      );
      expect(saveFallback.persisted).toBe(false);
      expect(saveFallback.preferences.themeId).toBe("crimson-dark");
      expect(saveFallback.preferences.ui?.borderRadius).toBe("none");

      await expect(
        saveUserThemePreferences(
          USER_A,
          { ui: { borderRadius: "giant" } },
          { mongoConfigured: false },
        ),
      ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });
    });

    it("lê e salva preferências em user_preferences no MongoDB", async () => {
      const { db, getMockCollection } = createMockDb();
      const col = getMockCollection<UserPreferencesDocument>(MONGO_COLLECTIONS.USER_PREFERENCES);
      const now = new Date();
      const prefDoc: UserPreferencesDocument = {
        _id: "pref-1",
        userId: USER_A,
        themeId: "vault-tec",
        sheetThemeId: "plugin:fallout_2d20:pipboy",
        shieldThemeId: "vault-tec",
        fonts: { headingId: "overseer", bodyId: "sans", presetId: "vault-tec" },
        ui: { borderRadius: "sm", textScale: "md", iconScale: "md" },
        shieldConfigByCampaign: {},
        customOverrides: {},
        createdAt: now,
        updatedAt: now,
      };

      col.findOne.mockResolvedValueOnce(prefDoc);
      const loaded = await getUserThemePreferences(USER_A, { db, mongoConfigured: true });
      expect(loaded.persisted).toBe(true);
      expect(loaded.preferences.themeId).toBe("vault-tec");
      expect(loaded.preferences.sheetThemeId).toBe("plugin:fallout_2d20:pipboy");

      col.findOneAndUpdate.mockResolvedValueOnce(prefDoc);
      const saved = await saveUserThemePreferences(
        USER_A,
        {
          themeId: "vault-tec",
          sheetThemeId: "plugin:fallout_2d20:pipboy",
          fonts: { headingId: "overseer", bodyId: "sans", presetId: "vault-tec" },
        },
        { db, mongoConfigured: true },
      );
      expect(saved.persisted).toBe(true);
      expect(saved.preferences.shieldThemeId).toBe("vault-tec");
    });
  });
});
