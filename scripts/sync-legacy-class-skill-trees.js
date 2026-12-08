// =============================================================================
// Libmork — Launcher Multiplataforma para `scripts/sync-legacy-class-skill-trees.ts`
// Transpila 100% em memória via `esbuild` (já presente no projeto), carrega
// `.env.local` / `.env` e executa no contexto de `node_modules` do projeto.
// =============================================================================

const fs = require("fs");
const Module = require("module");
const path = require("path");
const esbuild = require("esbuild");
const dotenv = require("dotenv");

const rootDir = path.resolve(__dirname, "..");

// Carrega variáveis de ambiente antes de importar módulos que usam DATABASE_URL
for (const envFile of [".env.local", ".env"]) {
  const fullPath = path.join(rootDir, envFile);
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath, override: false });
  }
}

async function run() {
  const entryTs = path.join(__dirname, "sync-legacy-class-skill-trees.ts");

  const result = await esbuild.build({
    entryPoints: [entryTs],
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    target: "node20",
    packages: "external",
    tsconfig: path.join(rootDir, "tsconfig.json"),
    logLevel: "error",
  });

  const compiledCode = result.outputFiles[0].text;
  const virtualFilename = path.join(__dirname, ".sync-legacy-class-skill-trees.compiled.cjs");

  const mod = new Module(virtualFilename, module);
  mod.filename = virtualFilename;
  mod.paths = Module._nodeModulePaths(__dirname);
  mod._compile(compiledCode, virtualFilename);
}

run().catch((err) => {
  console.error("[sync-class-trees] Erro ao compilar/executar script:", err);
  process.exit(1);
});
