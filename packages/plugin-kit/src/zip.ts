import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIR_HEADER_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;

const VERSION_NEEDED = 20;
const VERSION_MADE_BY_UNIX = (3 << 8) | 20;
const FLAG_UTF8 = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
const UNIX_FILE_EXTERNAL_ATTRS = (0o100644 << 16) >>> 0;
const UNIX_SYMLINK_FILE_TYPE = 0o120000;

const DEFAULT_MAX_ENTRIES = 5000;
const DEFAULT_MAX_ENTRY_BYTES = 128 * 1024 * 1024;
const DEFAULT_MAX_TOTAL_BYTES = 256 * 1024 * 1024;

const DEFAULT_MTIME = new Date("2026-01-01T00:00:00.000Z");

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? (0xedb88320 ^ (c >>> 1)) >>> 0 : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/** Calcula CRC-32 IEEE 802.3 como inteiro sem sinal de 32 bits. */
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = (CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)) >>> 0;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Calcula o hash SHA-256 hexadecimal em minúsculas de um buffer ou string. */
export function computeSha256(data: Buffer | Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** Calcula o hash SHA-256 hexadecimal de um arquivo em disco. */
export async function computeFileSha256(filePath: string): Promise<string> {
  const content = await fs.readFile(filePath);
  return computeSha256(content);
}

/** Formata conteúdo padrão de arquivo `.sha256` compatível com `sha256sum -c`. */
export function formatSha256File(hash: string, filename: string): string {
  return `${hash.toLowerCase()}  ${filename}\n`;
}

/** Verifica SHA-256 em tempo constante contra string hexadecimal de 64 caracteres. */
export function verifySha256(data: Buffer | Uint8Array | string, expectedHash: string): boolean {
  const normalized = expectedHash.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) {
    return false;
  }
  const actual = computeSha256(data);
  return crypto.timingSafeEqual(Buffer.from(actual, "utf8"), Buffer.from(normalized, "utf8"));
}

/**
 * Valida caminhos internos de entradas ZIP contra Zip-Slip, caminhos absolutos,
 * barras invertidas, drives Windows e caracteres nulos.
 */
export function assertSafeZipEntryPath(
  entryPath: string,
  options: { allowDirectory?: boolean } = {},
): string {
  if (typeof entryPath !== "string" || !entryPath.trim()) {
    throw new Error("Entrada ZIP possui caminho vazio.");
  }
  if (entryPath.includes("\0")) {
    throw new Error(`Entrada ZIP inválida contém byte nulo: "${entryPath}".`);
  }
  if (entryPath.includes("\\")) {
    throw new Error(`Entrada ZIP inválida contém barra invertida: "${entryPath}".`);
  }
  if (entryPath.startsWith("/") || /^[a-zA-Z]:/.test(entryPath)) {
    throw new Error(`Entrada ZIP inválida usa caminho absoluto (Zip-Slip): "${entryPath}".`);
  }

  const isDirectory = options.allowDirectory === true && entryPath.endsWith("/");
  if (entryPath.endsWith("/") && !isDirectory) {
    throw new Error(`Entrada ZIP de arquivo não pode terminar com "/": "${entryPath}".`);
  }

  const trimmed = isDirectory ? entryPath.slice(0, -1) : entryPath;
  if (!trimmed) {
    throw new Error(`Entrada ZIP inválida: "${entryPath}".`);
  }

  const segments = trimmed.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") {
      throw new Error(`Entrada ZIP insegura (Zip-Slip detectado): "${entryPath}".`);
    }
  }

  return entryPath;
}

function encodeDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(Math.max(date.getUTCFullYear(), 1980), 2107);
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

export interface ZipInputEntry {
  name: string;
  data: Buffer | Uint8Array | string;
  mtime?: Date;
}

export interface CreateZipOptions {
  mtime?: Date;
  compressLevel?: number;
}

/** Gera um arquivo ZIP (`.lmpkg`) em memória com compressão Deflate e headers PKZIP padrão. */
export function createZipBuffer(
  entries: readonly ZipInputEntry[],
  options: CreateZipOptions = {},
): Buffer {
  const defaultMtime = options.mtime ?? DEFAULT_MTIME;
  const compressLevel = options.compressLevel ?? 9;

  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const seenNames = new Set<string>();

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of sorted) {
    const safeName = assertSafeZipEntryPath(entry.name);
    if (seenNames.has(safeName)) {
      throw new Error(`Entrada ZIP duplicada: "${safeName}".`);
    }
    seenNames.add(safeName);

    const rawData =
      typeof entry.data === "string"
        ? Buffer.from(entry.data, "utf8")
        : Buffer.isBuffer(entry.data)
          ? entry.data
          : Buffer.from(entry.data);
    const nameBuf = Buffer.from(safeName, "utf8");
    const entryCrc = crc32(rawData);
    const deflated = zlib.deflateRawSync(rawData, { level: compressLevel });
    const useDeflate = deflated.length < rawData.length;
    const method = useDeflate ? METHOD_DEFLATE : METHOD_STORE;
    const payload = useDeflate ? deflated : rawData;
    const { dosTime, dosDate } = encodeDosDateTime(entry.mtime ?? defaultMtime);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(LOCAL_FILE_HEADER_SIGNATURE, 0);
    localHeader.writeUInt16LE(VERSION_NEEDED, 4);
    localHeader.writeUInt16LE(FLAG_UTF8, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(entryCrc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(rawData.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBuf.copy(localHeader, 30);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(CENTRAL_DIR_HEADER_SIGNATURE, 0);
    centralHeader.writeUInt16LE(VERSION_MADE_BY_UNIX, 4);
    centralHeader.writeUInt16LE(VERSION_NEEDED, 6);
    centralHeader.writeUInt16LE(FLAG_UTF8, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(entryCrc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(rawData.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(UNIX_FILE_EXTERNAL_ATTRS, 38);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);

    localParts.push(localHeader, payload);
    centralParts.push(centralHeader);
    offset += localHeader.length + payload.length;
  }

  const centralBuffer = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIGNATURE, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuffer, eocd]);
}

export interface CreateZipFromDirectoryOptions extends CreateZipOptions {
  exclude?: (relativePosixPath: string) => boolean;
}

export interface CreateZipDirectoryResult {
  zipPath: string;
  zipBuffer: Buffer;
  sha256: string;
  sizeBytes: number;
  entries: string[];
}

async function collectDirectoryFiles(
  rootDir: string,
  currentDir: string,
  exclude?: (relativePosixPath: string) => boolean,
): Promise<ZipInputEntry[]> {
  const dirEntries = await fs.readdir(currentDir, { withFileTypes: true });
  const collected: ZipInputEntry[] = [];

  for (const dirent of dirEntries) {
    const absPath = path.join(currentDir, dirent.name);
    const relPosix = path.relative(rootDir, absPath).split(path.sep).join("/");
    if (exclude && exclude(relPosix)) {
      continue;
    }

    if (dirent.isDirectory()) {
      const nested = await collectDirectoryFiles(rootDir, absPath, exclude);
      collected.push(...nested);
    } else if (dirent.isFile()) {
      const data = await fs.readFile(absPath);
      collected.push({ name: relPosix, data });
    }
  }

  return collected;
}

/** Empacota todos os arquivos de `sourceDir` em um ZIP `.lmpkg` e calcula seu SHA-256. */
export async function createZipFromDirectory(
  sourceDir: string,
  outputZipPath: string,
  options: CreateZipFromDirectoryOptions = {},
): Promise<CreateZipDirectoryResult> {
  const resolvedSource = path.resolve(sourceDir);
  const resolvedOutput = path.resolve(outputZipPath);
  const files = await collectDirectoryFiles(resolvedSource, resolvedSource, options.exclude);
  if (files.length === 0) {
    throw new Error(`Nenhum arquivo encontrado para empacotar em "${resolvedSource}".`);
  }

  const zipBuffer = createZipBuffer(files, options);
  await fs.mkdir(path.dirname(resolvedOutput), { recursive: true });
  await fs.writeFile(resolvedOutput, zipBuffer);

  return {
    zipPath: resolvedOutput,
    zipBuffer,
    sha256: computeSha256(zipBuffer),
    sizeBytes: zipBuffer.length,
    entries: files.map((file) => file.name).sort(),
  };
}

export interface ZipReadEntry {
  name: string;
  data: Buffer;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  method: number;
}

export interface ReadZipOptions {
  maxEntries?: number;
  maxEntryBytes?: number;
  maxTotalBytes?: number;
}

export interface ZipVerificationResult {
  valid: boolean;
  entryCount: number;
  totalUncompressedBytes: number;
  entries: string[];
}

function findEocdOffset(zipBuffer: Buffer): number {
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = zipBuffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === zipBuffer.length) {
        return i;
      }
    }
  }
  throw new Error("Arquivo ZIP inválido: cabeçalho End of Central Directory não encontrado.");
}

/**
 * Lê e valida integralmente um buffer ZIP, verificando assinaturas, limites de tamanho,
 * proteção anti-Zip-Slip, rejeição de symlinks e CRC-32 de cada entrada.
 */
export function readZipBuffer(zipBuffer: Buffer, options: ReadZipOptions = {}): ZipReadEntry[] {
  if (zipBuffer.length < 22) {
    throw new Error("Arquivo ZIP inválido: buffer menor que o cabeçalho mínimo.");
  }

  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  const maxEntryBytes = options.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;

  const eocdOffset = findEocdOffset(zipBuffer);
  const diskNumber = zipBuffer.readUInt16LE(eocdOffset + 4);
  const cdStartDisk = zipBuffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = zipBuffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdSize = zipBuffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);

  if (diskNumber !== 0 || cdStartDisk !== 0 || entriesOnDisk !== totalEntries) {
    throw new Error("Arquivos ZIP multi-volume não são suportados.");
  }
  if (totalEntries > maxEntries) {
    throw new Error(`Arquivo ZIP excede o limite de ${maxEntries} entradas (${totalEntries}).`);
  }
  if (cdOffset + cdSize > eocdOffset) {
    throw new Error("Arquivo ZIP corrompido: Central Directory fora dos limites.");
  }

  const results: ZipReadEntry[] = [];
  const seenNames = new Set<string>();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > cdOffset + cdSize) {
      throw new Error("Arquivo ZIP truncado no Central Directory.");
    }
    if (zipBuffer.readUInt32LE(cursor) !== CENTRAL_DIR_HEADER_SIGNATURE) {
      throw new Error("Cabeçalho de Central Directory ZIP inválido.");
    }

    const flags = zipBuffer.readUInt16LE(cursor + 8);
    const method = zipBuffer.readUInt16LE(cursor + 10);
    const expectedCrc = zipBuffer.readUInt32LE(cursor + 16);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const uncompressedSize = zipBuffer.readUInt32LE(cursor + 24);
    const nameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const externalAttrs = zipBuffer.readUInt32LE(cursor + 38);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const nextCursor = nameStart + nameLen + extraLen + commentLen;
    if (nextCursor > cdOffset + cdSize) {
      throw new Error("Entrada de Central Directory excede o tamanho declarado.");
    }

    const rawName = zipBuffer.subarray(nameStart, nameStart + nameLen).toString("utf8");
    cursor = nextCursor;

    const unixFileType = (externalAttrs >>> 16) & 0o170000;
    if (unixFileType === UNIX_SYMLINK_FILE_TYPE) {
      throw new Error(`Symlinks não são permitidos em pacotes .lmpkg: "${rawName}".`);
    }

    if ((flags & 0x0001) !== 0) {
      throw new Error(`Entradas criptografadas não são suportadas no ZIP: "${rawName}".`);
    }

    const isDirEntry = rawName.endsWith("/") && uncompressedSize === 0;
    const safeName = assertSafeZipEntryPath(rawName, { allowDirectory: isDirEntry });
    if (seenNames.has(safeName)) {
      throw new Error(`Entrada duplicada detectada no ZIP: "${safeName}".`);
    }
    seenNames.add(safeName);

    if (isDirEntry) {
      continue;
    }

    if (uncompressedSize > maxEntryBytes) {
      throw new Error(
        `Entrada "${safeName}" excede o tamanho máximo permitido (${maxEntryBytes} bytes).`,
      );
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > maxTotalBytes) {
      throw new Error(`Tamanho descomprimido total excede o limite de ${maxTotalBytes} bytes.`);
    }

    if (localHeaderOffset + 30 > cdOffset) {
      throw new Error(`Offset de cabeçalho local inválido para "${safeName}".`);
    }
    if (zipBuffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIGNATURE) {
      throw new Error(`Cabeçalho local ZIP inválido para "${safeName}".`);
    }

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > cdOffset) {
      throw new Error(`Dados comprimidos fora dos limites para "${safeName}".`);
    }

    const compressedSlice = zipBuffer.subarray(dataStart, dataEnd);
    let decompressed: Buffer;

    if (method === METHOD_STORE) {
      decompressed = Buffer.from(compressedSlice);
    } else if (method === METHOD_DEFLATE) {
      decompressed = zlib.inflateRawSync(compressedSlice, { maxOutputLength: maxEntryBytes });
    } else {
      throw new Error(`Método de compressão ZIP não suportado (${method}) para "${safeName}".`);
    }

    if (decompressed.length !== uncompressedSize) {
      throw new Error(
        `Tamanho descomprimido divergente para "${safeName}": esperado ${uncompressedSize}, obtido ${decompressed.length}.`,
      );
    }

    const actualCrc = crc32(decompressed);
    if (actualCrc !== expectedCrc) {
      throw new Error(
        `CRC-32 inválido para "${safeName}": esperado 0x${expectedCrc.toString(16)}, obtido 0x${actualCrc.toString(16)}.`,
      );
    }

    results.push({
      name: safeName,
      data: decompressed,
      crc32: actualCrc,
      compressedSize,
      uncompressedSize,
      method,
    });
  }

  return results;
}

/** Verifica a integridade completa de um buffer ZIP sem gravar arquivos em disco. */
export function verifyZipBuffer(
  zipBuffer: Buffer,
  options: ReadZipOptions = {},
): ZipVerificationResult {
  const entries = readZipBuffer(zipBuffer, options);
  const totalUncompressedBytes = entries.reduce((sum, entry) => sum + entry.uncompressedSize, 0);
  return {
    valid: true,
    entryCount: entries.length,
    totalUncompressedBytes,
    entries: entries.map((entry) => entry.name),
  };
}

/** Extrai um pacote ZIP para `targetDir` validando cada caminho contra Zip-Slip. */
export async function extractZipSafe(
  zipBuffer: Buffer,
  targetDir: string,
  options: ReadZipOptions = {},
): Promise<string[]> {
  const resolvedRoot = path.resolve(targetDir);
  await fs.mkdir(resolvedRoot, { recursive: true });
  const entries = readZipBuffer(zipBuffer, options);
  const extractedPaths: string[] = [];

  for (const entry of entries) {
    const destination = path.resolve(resolvedRoot, entry.name);
    if (destination !== resolvedRoot && !destination.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Extração bloqueada por proteção Zip-Slip: "${entry.name}".`);
    }
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, entry.data);
    extractedPaths.push(destination);
  }

  return extractedPaths;
}
