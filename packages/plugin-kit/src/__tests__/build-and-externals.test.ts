// @vitest-environment node
import * as esbuild from "esbuild";
import * as Lucide from "lucide-react";
import * as React from "react";
import * as ReactDom from "react-dom";
import * as Sdk from "@libmork/sdk";
import { z } from "zod";
import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildPlugin } from "../commands/build.js";
import { checkClientBundleForEmbeddedReact } from "../commands/validate.js";
import { hostExternalsPlugin } from "../host-externals-plugin.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const TEMPLATE_DIR = path.join(REPO_ROOT, "templates", "libmork-plugin-template");
const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  delete (globalThis as Record<string, unknown>).__LIBMORK_HOST__;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("hostExternalsPlugin & buildPlugin", () => {
  it("externaliza React, JSX runtime, lucide-react, zod e @libmork/sdk para window.__LIBMORK_HOST__.deps", async () => {
    const workDir = await makeTempDir("libmork-externals-");
    const entryFile = path.join(workDir, "entry.tsx");
    const outFile = path.join(workDir, "client.mjs");

    await fs.writeFile(
      entryFile,
      `
import React from "react";
import * as ReactDomMod from "react-dom";
import { Shield } from "lucide-react";
import { z } from "zod";
import { LIBMORK_SDK_VERSION, useLibmorkHost } from "@libmork/sdk";

export const schema = z.object({ name: z.string().min(1) });
export const HostReact = React;
export const HostReactDom = ReactDomMod;
export const HostShieldIcon = Shield;
export const sdkVer = LIBMORK_SDK_VERSION;
export const hookRef = useLibmorkHost;

export function SampleComponent() {
  return <div data-ok="true"><Shield size={16} /></div>;
}
`,
      "utf8",
    );

    await esbuild.build({
      entryPoints: [entryFile],
      outfile: outFile,
      bundle: true,
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      jsx: "automatic",
      plugins: [hostExternalsPlugin()],
    });

    const compiled = await fs.readFile(outFile, "utf8");
    expect(compiled).toContain("__LIBMORK_HOST__");
    expect(checkClientBundleForEmbeddedReact(compiled)).toEqual([]);

    // Testa execução real com deps.zod = z diretamente e sem deps.jsxRuntime explícito (fallback para deps.react.createElement)
    (globalThis as Record<string, unknown>).__LIBMORK_HOST__ = {
      deps: {
        react: React,
        reactDom: ReactDom,
        lucideReact: Lucide,
        zod: z,
        sdk: Sdk,
      },
    };

    const imported = (await import(pathToFileURL(outFile).href)) as {
      HostReact: typeof React;
      HostShieldIcon: typeof Lucide.Shield;
      sdkVer: string;
      hookRef: typeof Sdk.useLibmorkHost;
      schema: typeof z extends never ? never : { parse: (v: unknown) => { name: string } };
      SampleComponent: () => React.ReactElement;
    };

    expect(imported.HostReact.createElement).toBe(React.createElement);
    expect(imported.HostShieldIcon).toBe(Lucide.Shield);
    expect(imported.sdkVer).toBe(Sdk.LIBMORK_SDK_VERSION);
    expect(imported.hookRef).toBe(Sdk.useLibmorkHost);
    expect(imported.schema.parse({ name: "Valeros" })).toEqual({ name: "Valeros" });

    const element = imported.SampleComponent();
    expect(element.type).toBe("div");
    expect((element.props as Record<string, unknown>)["data-ok"]).toBe("true");
  });

  it("compila templates/libmork-plugin-template gerando client.mjs, rules.mjs, styles.css escopado e estáticos", async () => {
    const outDir = await makeTempDir("libmork-template-dist-");
    const result = await buildPlugin({
      projectDir: TEMPLATE_DIR,
      outDir,
      minify: true,
    });

    expect(result.pluginId).toBe("example-system");

    const clientCode = await fs.readFile(path.join(outDir, "client.mjs"), "utf8");
    const rulesCode = await fs.readFile(path.join(outDir, "rules.mjs"), "utf8");
    const stylesCss = await fs.readFile(path.join(outDir, "styles.css"), "utf8");
    const manifestRaw = await fs.readFile(path.join(outDir, "manifest.json"), "utf8");
    const itemsRaw = await fs.readFile(path.join(outDir, "compendiums", "items.json"), "utf8");

    expect(clientCode).toContain("__LIBMORK_HOST__");
    expect(checkClientBundleForEmbeddedReact(clientCode)).toEqual([]);
    expect(rulesCode).not.toContain("__LIBMORK_HOST__");
    expect(checkClientBundleForEmbeddedReact(rulesCode)).toEqual([]);

    expect(stylesCss).toContain('[data-plugin-id="example-system"] .example-sheet');
    expect(stylesCss).toContain("@keyframes example-pulse");
    expect(stylesCss).toContain("@media (max-width: 768px)");

    expect(JSON.parse(manifestRaw).id).toBe("example-system");
    expect(Array.isArray(JSON.parse(itemsRaw))).toBe(true);

    // Importa rules.mjs diretamente em Node.js sem browser nem __LIBMORK_HOST__
    const rulesModule = (await import(pathToFileURL(path.join(outDir, "rules.mjs")).href)) as {
      exampleRulesAdapter: Sdk.RulesEngineAdapter<{
        name: string;
        archetype: string;
        level: number;
        attributes: { might: number; agility: number; mind: number };
        hp: { current: number; max: number };
        energy: { current: number; max: number };
      }>;
    };

    const adapter = rulesModule.exampleRulesAdapter;
    expect(adapter.systemId).toBe("example-system");

    const charData = {
      name: "Lyra",
      archetype: "Batedora",
      level: 2,
      attributes: { might: 12, agility: 16, mind: 14 },
      hp: { current: 7, max: 16 },
      energy: { current: 4, max: 4 },
    };

    const derived = adapter.computeDerived(charData);
    expect(derived).toMatchObject({ defense: 14, isBloodied: true });

    const rollResult = await adapter.roll({ pool: 1, sides: 20, modifier: 3 });
    expect(rollResult.dice).toHaveLength(1);
    expect(rollResult.total).toBe(rollResult.dice[0].value + 3);

    const actionResult = await adapter.resolveAction("heal", { amount: 5 }, { data: charData });
    expect(actionResult.success).toBe(true);
    expect(actionResult.data?.hp.current).toBe(12);
    expect(actionResult.summary?.resources[0]?.current).toBe(12);
  });

  it("rejeita build quando rules importa React ou dependências de DOM", async () => {
    const workDir = await makeTempDir("libmork-bad-rules-");
    await fs.mkdir(path.join(workDir, "src", "rules"), { recursive: true });
    await fs.writeFile(
      path.join(workDir, "manifest.json"),
      JSON.stringify({
        id: "bad-rules",
        name: "Bad Rules",
        version: "1.0.0",
        sdkVersion: "^1.0.0",
        description: "Teste",
        entries: { client: "./client.mjs", rules: "./rules.mjs" },
        permissions: [],
      }),
      "utf8",
    );
    await fs.writeFile(path.join(workDir, "src", "index.ts"), "export const x = 1;\n", "utf8");
    await fs.writeFile(
      path.join(workDir, "src", "rules", "index.ts"),
      'import * as React from "react";\nexport const bad = React.version;\n',
      "utf8",
    );

    await expect(
      buildPlugin({
        projectDir: workDir,
        outDir: path.join(workDir, "dist"),
      }),
    ).rejects.toThrow();
  });
});
