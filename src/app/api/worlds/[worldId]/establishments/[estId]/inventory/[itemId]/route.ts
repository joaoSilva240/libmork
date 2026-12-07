import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { establishmentInventory } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { z } from "zod";

const updateInventoryItemSchema = z.object({
  name: z.string().trim().min(1, "Nome não pode ser vazio").max(100).optional(),
  description: z.string().max(2000).optional().nullable(),
  priceGold: z.number().int().min(0, "Preço deve ser maior ou igual a zero").optional(),
  stock: z.number().int().min(-1, "Estoque deve ser maior ou igual a -1").optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ worldId: string; estId: string; itemId: string }> },
) {
  try {
    const session = await getSession();
    const user = session?.user;
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

    const { itemId } = await params;
    const body = await req.json();
    const validation = updateInventoryItemSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Dados inválidos", errors: validation.error.issues },
        { status: 400 },
      );
    }

    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (validation.data.name !== undefined) updateData.name = validation.data.name;
    if (validation.data.description !== undefined) {
      updateData.description = validation.data.description;
    }
    if (validation.data.priceGold !== undefined) updateData.priceGold = validation.data.priceGold;
    if (validation.data.stock !== undefined) updateData.stock = validation.data.stock;

    if (Object.keys(updateData).length === 1) {
      return NextResponse.json(
        { success: false, error: "Nenhum campo informado para atualização" },
        { status: 400 },
      );
    }

    const [updated] = await db
      .update(establishmentInventory)
      .set(updateData)
      .where(eq(establishmentInventory.id, itemId))
      .returning();

    if (!updated) {
      return NextResponse.json({ success: false, error: "Item não encontrado" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    console.error("[Update Inventory Item Error]:", err);
    return NextResponse.json({ error: "Erro ao atualizar item" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ worldId: string; estId: string; itemId: string }> },
) {
  try {
    const session = await getSession();
    const user = session?.user;
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

    const { itemId } = await params;
    await db.delete(establishmentInventory).where(eq(establishmentInventory.id, itemId));

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Delete Inventory Item Error]:", err);
    return NextResponse.json({ error: "Erro ao remover item" }, { status: 500 });
  }
}
