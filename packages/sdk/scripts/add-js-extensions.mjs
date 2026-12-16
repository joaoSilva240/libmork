import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const distDirectory = fileURLToPath(new URL("../dist/", import.meta.url));

async function visit(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await visit(filePath);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;

    const source = await readFile(filePath, "utf8");
    const output = source.replace(
      /(\bfrom\s*|\bimport\s*\(\s*)(["'])(\.{1,2}\/[^"']+)\2/g,
      (match, prefix, quote, specifier) => {
        if (path.extname(specifier)) return match;
        return `${prefix}${quote}${specifier}.js${quote}`;
      },
    );

    if (output !== source) await writeFile(filePath, output, "utf8");
  }
}

await visit(distDirectory);
