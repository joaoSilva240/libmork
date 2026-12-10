// =============================================================================
// Libmork — Offload Opcional de Assets Estáticos Pesados (CDN / Bucket S3)
// =============================================================================
// Quando NEXT_PUBLIC_STATIC_ASSETS_BASE_URL não está configurada, mantém
// 100% fallback local para os arquivos em `public/`.
// =============================================================================

export const HEAVY_STATIC_ASSET_PATHS = [
  "/wallpaperflare-cropped.jpg",
  "/Buttons/Button 1.png",
  "/Buttons/Button 2.png",
  "/Buttons/Button 3.png",
  "/Buttons/Button 4.png",
  "/Wallpapers/Master.jpg",
  "/Wallpapers/Jogadores.jpg",
  "/assets/ancestry-banners/",
] as const;

/**
 * Resolve a URL de um asset estático de `public/`.
 * Se `NEXT_PUBLIC_STATIC_ASSETS_BASE_URL` estiver configurada com uma URL HTTP(S) válida,
 * aponta para o bucket/CDN externo codificando cada segmento (ex.: espaços em `Button 1.png`).
 * Caso contrário, retorna o caminho local `/...` inalterado.
 */
export function getStaticAssetUrl(publicPath: string): string {
  const normalized = publicPath.startsWith("/") ? publicPath : `/${publicPath}`;
  const rawBase = process.env.NEXT_PUBLIC_STATIC_ASSETS_BASE_URL?.trim();

  if (!rawBase) {
    return normalized;
  }

  let parsedBase: URL;
  try {
    parsedBase = new URL(rawBase);
    if (parsedBase.protocol !== "http:" && parsedBase.protocol !== "https:") {
      return normalized;
    }
  } catch {
    return normalized;
  }

  const cleanBase = rawBase.replace(/\/+$/, "");
  const encodedPath = normalized
    .split("/")
    .map((segment, index) => (index === 0 ? "" : encodeURIComponent(segment)))
    .join("/");

  return `${cleanBase}${encodedPath}`;
}
