// @vitest-environment node
import { afterEach, describe, it, expect } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  assertSafeZipEntryPath,
  computeSha256,
  crc32,
  createZipBuffer,
  extractZipSafe,
  formatSha256File,
  readZipBuffer,
  verifySha256,
  verifyZipBuffer,
} from "../zip.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

function buildRawCraftedZip(entryName: string, payload: Buffer): Buffer {
  const nameBuf = Buffer.from(entryName, "utf8");
  const entryCrc = crc32(payload);

  const localHeader = Buffer.alloc(30 + nameBuf.length);
  localHeader.writeUInt32LE(0x04034b50, 0);
  localHeader.writeUInt16LE(20, 4);
  localHeader.writeUInt16LE(0x0800, 6);
  localHeader.writeUInt16LE(0, 8);
  localHeader.writeUInt32LE(entryCrc, 14);
  localHeader.writeUInt32LE(payload.length, 18);
  localHeader.writeUInt32LE(payload.length, 22);
  localHeader.writeUInt16LE(nameBuf.length, 26);
  nameBuf.copy(localHeader, 30);

  const centralHeader = Buffer.alloc(46 + nameBuf.length);
  centralHeader.writeUInt32LE(0x02014b50, 0);
  centralHeader.writeUInt16LE((3 << 8) | 20, 4);
  centralHeader.writeUInt16LE(20, 6);
  centralHeader.writeUInt16LE(0x0800, 8);
  centralHeader.writeUInt16LE(0, 10);
  centralHeader.writeUInt32LE(entryCrc, 16);
  centralHeader.writeUInt32LE(payload.length, 20);
  centralHeader.writeUInt32LE(payload.length, 24);
  centralHeader.writeUInt16LE(nameBuf.length, 28);
  centralHeader.writeUInt32LE((0o100644 << 16) >>> 0, 38);
  centralHeader.writeUInt32LE(0, 42);
  nameBuf.copy(centralHeader, 46);

  const cdOffset = localHeader.length + payload.length;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralHeader.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return Buffer.concat([localHeader, payload, centralHeader, eocd]);
}

describe("zip & sha256", () => {
  it("gera e lê arquivos ZIP preservando conteúdo textual, binário e Unicode", () => {
    const binaryData = Buffer.from([0x00, 0x01, 0xfe, 0xff, 0x42, 0x7f]);
    const zipBuffer = createZipBuffer([
      { name: "manifest.json", data: '{"id":"demo"}' },
      { name: "assets/ícone.bin", data: binaryData },
      { name: "empty.txt", data: Buffer.alloc(0) },
    ]);

    const verification = verifyZipBuffer(zipBuffer);
    expect(verification.valid).toBe(true);
    expect(verification.entryCount).toBe(3);
    expect(verification.entries).toEqual(["assets/ícone.bin", "empty.txt", "manifest.json"]);

    const entries = readZipBuffer(zipBuffer);
    const byName = new Map(entries.map((entry) => [entry.name, entry]));
    expect(byName.get("manifest.json")?.data.toString("utf8")).toBe('{"id":"demo"}');
    expect(byName.get("assets/ícone.bin")?.data).toEqual(binaryData);
    expect(byName.get("empty.txt")?.data.length).toBe(0);
  });

  it("detecta corrupção de CRC-32 na leitura do ZIP", () => {
    const zipBuffer = createZipBuffer([
      { name: "data.txt", data: "conteudo integro repetido ".repeat(20) },
    ]);
    // Corrompe um byte do payload armazenado logo após o cabeçalho local (30 + 8 = 38)
    const corrupted = Buffer.from(zipBuffer);
    corrupted[42] ^= 0xff;

    expect(() => readZipBuffer(corrupted)).toThrow();
  });

  it("bloqueia caminhos inseguros (Zip-Slip) na criação e na leitura", async () => {
    const unsafePaths = [
      "../escape.txt",
      "a/../../escape.txt",
      "/etc/passwd",
      "C:\\Windows\\system32\\cmd.exe",
      "sub\\file.txt",
      "bad\0name.txt",
    ];

    for (const unsafe of unsafePaths) {
      expect(() => assertSafeZipEntryPath(unsafe)).toThrow();
      expect(() => createZipBuffer([{ name: unsafe, data: "x" }])).toThrow();
    }

    const craftedTraversalZip = buildRawCraftedZip("../evil.txt", Buffer.from("pwn", "utf8"));
    expect(() => readZipBuffer(craftedTraversalZip)).toThrow(/Zip-Slip/i);

    const outDir = await makeTempDir("libmork-zip-safe-");
    await expect(extractZipSafe(craftedTraversalZip, outDir)).rejects.toThrow(/Zip-Slip/i);
  });

  it("extrai ZIP seguro e valida hashes SHA-256", async () => {
    const zipBuffer = createZipBuffer([
      { name: "manifest.json", data: '{"id":"safe"}' },
      { name: "compendiums/items.json", data: "[]" },
    ]);

    const sha = computeSha256(zipBuffer);
    expect(sha).toMatch(/^[a-f0-9]{64}$/);
    expect(verifySha256(zipBuffer, sha.toUpperCase())).toBe(true);
    expect(verifySha256(zipBuffer, "0".repeat(64))).toBe(false);
    expect(formatSha256File(sha, "safe-1.0.0.lmpkg")).toBe(`${sha}  safe-1.0.0.lmpkg\n`);

    const extractDir = await makeTempDir("libmork-zip-extract-");
    const files = await extractZipSafe(zipBuffer, extractDir);
    expect(files).toHaveLength(2);

    const extractedManifest = await fs.readFile(path.join(extractDir, "manifest.json"), "utf8");
    expect(extractedManifest).toBe('{"id":"safe"}');
  });
});
