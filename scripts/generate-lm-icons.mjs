import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HEADER = "// Gerado por scripts/generate-lm-icons.mjs — não edite à mão.\n";
const ICON_VIEW_BOX = "0 0 128 128";
const EMBLEM_VIEW_BOX = "0 0 135 135";

function pascalCase(name) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function componentName(name) {
  return `Lm${pascalCase(name)}Icon`;
}

function readSymbol(dir, name, expectedViewBox) {
  const svg = readFileSync(path.join(dir, `${name}.svg`), "utf8");
  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1];
  const pathTag = svg.match(/<path[^>]*>/)?.[0];
  const d = pathTag?.match(/\sd="([^"]+)"/)?.[1];
  const fillRule = pathTag?.match(/fill-rule="([^"]+)"/)?.[1];

  if (!viewBox || !pathTag || !d) {
    throw new Error(`SVG sem viewBox ou path: ${name}.svg`);
  }
  if (viewBox !== expectedViewBox) {
    throw new Error(`viewBox inesperado em ${name}.svg: ${viewBox}`);
  }

  return { d, fillRule, viewBox };
}

function componentSource(name, symbol) {
  const fillRule = symbol.fillRule ? `\n        fillRule="${symbol.fillRule}"` : "";
  return `${HEADER}import { LmIconBase, type LmIconProps } from "./LmIconBase";

export function ${componentName(name)}(props: LmIconProps) {
  return (
    <LmIconBase {...props}>
      <path${fillRule}
        d="${symbol.d}"
      />
    </LmIconBase>
  );
}
`;
}

function indexSource(names) {
  const imports = names
    .map((name) => `import { ${componentName(name)} } from "./${componentName(name)}";`)
    .join("\n");
  const union = names.map((name) => `  | "${name}"`).join("\n");
  const registry = names.map((name) => `  ${name}: ${componentName(name)},`).join("\n");
  const reexports = names.map((name) => `  ${componentName(name)},`).join("\n");

  return `${HEADER}import type { ComponentType } from "react";
import type { LmIconProps } from "./LmIconBase";
${imports}

export type LmIconName =
${union};

export const LM_ICONS: Record<LmIconName, ComponentType<LmIconProps>> = {
${registry}
};

export {
${reexports}
};
export type { LmIconProps };
`;
}

function symbolNames(iconsDir) {
  return readdirSync(iconsDir)
    .filter((file) => file.endsWith(".svg"))
    .map((file) => file.replace(/\.svg$/, ""))
    .sort();
}

export function generateLmIconFiles(iconsDir) {
  const names = symbolNames(iconsDir);
  const files = new Map();

  for (const name of names) {
    files.set(
      `${componentName(name)}.tsx`,
      componentSource(name, readSymbol(iconsDir, name, ICON_VIEW_BOX)),
    );
  }
  files.set("index.ts", indexSource(names));

  return files;
}

export function generateLmEmblemFile(brandDir) {
  const symbol = readSymbol(brandDir, "emblem", EMBLEM_VIEW_BOX);
  const fillRule = symbol.fillRule ? `\n        fillRule="${symbol.fillRule}"` : "";

  return `${HEADER}import { LmIconBase, type LmIconProps } from "../icons/LmIconBase";

export function LmEmblem(props: LmIconProps) {
  return (
    <LmIconBase viewBox="${EMBLEM_VIEW_BOX}" size={40} {...props}>
      <path${fillRule}
        d="${symbol.d}"
      />
    </LmIconBase>
  );
}
`;
}

export function writeLmIconFiles(iconsDir, outDir) {
  const files = generateLmIconFiles(iconsDir);
  mkdirSync(outDir, { recursive: true });
  for (const [fileName, content] of files) {
    writeFileSync(path.join(outDir, fileName), content, "utf8");
  }
  return files;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const files = writeLmIconFiles(
    path.join(root, "public/assets/libmork/icons"),
    path.join(root, "src/components/icons"),
  );

  const brandDir = path.join(root, "src/components/brand");
  mkdirSync(brandDir, { recursive: true });
  writeFileSync(
    path.join(brandDir, "LmEmblem.tsx"),
    generateLmEmblemFile(path.join(root, "public/assets/libmork/brand")),
    "utf8",
  );

  console.log(
    `${files.size} arquivos gerados em src/components/icons e LmEmblem.tsx em src/components/brand`,
  );
}
