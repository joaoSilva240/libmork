// =============================================================================
// Libmork — API Route: Upload de Avatar e Banner do Perfil de Mestre
// =============================================================================

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { requireAuth } from "@/lib/auth/session";
import { deleteStoredFileByUrl, saveImage } from "@/lib/utils/uploads";
import { logger } from "@/lib/logger";

/**
 * POST /api/community/profile/image
 * FormData:
 * - "image": File (JPG, PNG ou WEBP)
 * - "target": "avatar" | "banner"
 */
export async function POST(request: NextRequest) {
  try {
    const session = await requireAuth();
    if (!session) {
      return NextResponse.json({ success: false, error: "Não autenticado" }, { status: 401 });
    }

    const [existingUser] = await db
      .select({
        id: users.id,
        masterAvatar: users.masterAvatar,
        masterBannerUrl: users.masterBannerUrl,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    if (!existingUser) {
      return NextResponse.json(
        { success: false, error: "Usuário não encontrado" },
        { status: 404 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("image");
    const target = formData.get("target") ?? "avatar";

    if (target !== "avatar" && target !== "banner") {
      return NextResponse.json(
        { success: false, error: "Destino inválido. Use 'avatar' ou 'banner'." },
        { status: 400 },
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Arquivo de imagem não enviado (campo 'image')" },
        { status: 400 },
      );
    }

    let filename: string;
    try {
      filename = await saveImage(file, `profiles/${session.user.id}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Erro ao salvar imagem";
      return NextResponse.json({ success: false, error: message }, { status: 400 });
    }

    const url = `/api/uploads/profiles/${session.user.id}/${filename}`;
    const oldUrl = target === "banner" ? existingUser.masterBannerUrl : existingUser.masterAvatar;

    const [updatedUser] = await db
      .update(users)
      .set(target === "banner" ? { masterBannerUrl: url } : { masterAvatar: url })
      .where(eq(users.id, session.user.id))
      .returning({
        id: users.id,
        displayName: users.displayName,
        masterName: users.masterName,
        masterAvatar: users.masterAvatar,
        masterBio: users.masterBio,
        masterBannerUrl: users.masterBannerUrl,
      });

    if (oldUrl && oldUrl !== url) {
      await deleteStoredFileByUrl(oldUrl);
    }

    return NextResponse.json({
      success: true,
      url,
      target,
      profile: {
        id: updatedUser.id,
        displayName: updatedUser.displayName,
        masterName: updatedUser.masterName || updatedUser.displayName,
        masterAvatar: updatedUser.masterAvatar,
        masterBio: updatedUser.masterBio,
        masterBannerUrl: updatedUser.masterBannerUrl,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Erro ao fazer upload de imagem do perfil de mestre");
    return NextResponse.json(
      { success: false, error: "Erro interno ao enviar imagem do perfil" },
      { status: 500 },
    );
  }
}
