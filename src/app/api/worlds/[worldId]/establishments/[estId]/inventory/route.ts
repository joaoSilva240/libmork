import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { establishmentInventory } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { getSession } from "@/lib/auth/session";
import { isMongoConfigured, getMongoDb } from "@/lib/db/mongo";
import { CompendiumRepo } from "@/lib/persistence";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ worldId: string; estId: string }> },
) {
  try {
    const { estId } = await params;
    const items = await db
      .select()
      .from(establishmentInventory)
      .where(eq(establishmentInventory.establishmentId, estId))
      .orderBy(desc(establishmentInventory.createdAt));

    return NextResponse.json({ success: true, data: items });
  } catch (err) {
    console.error("[Get Establishment Inventory Error]:", err);
    return NextResponse.json({ error: "Erro ao buscar inventário" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ worldId: string; estId: string }> },
) {
  try {
    const session = await getSession();
    const user = session?.user;
    if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

    const { estId } = await params;
    const body = await req.json();
    const { name, description, contentType, priceGold, stock, contentId, compendiumEntryId } = body;

    let resolvedName = name;
    let resolvedDescription = description;
    let resolvedContentType = contentType || "items";
    let resolvedContentId = contentId || null;
    if (compendiumEntryId) {
      if (!isMongoConfigured()) return NextResponse.json({ error: "MongoDB indisponível" }, { status: 503 });
      const entry = await new CompendiumRepo(await getMongoDb()).findById(compendiumEntryId);
      if (!entry) return NextResponse.json({ error: "Entrada de compêndio não encontrada" }, { status: 404 });
      resolvedName = entry.name;
      resolvedDescription = typeof entry.data.description === "string" ? entry.data.description : null;
      resolvedContentType = entry.collectionType;
      resolvedContentId = compendiumEntryId;
    }

    if (!name) {
      return NextResponse.json({ error: "Nome do produto é obrigatório" }, { status: 400 });
    }

    const [newItem] = await db
      .insert(establishmentInventory)
      .values({
        establishmentId: estId,
        name: resolvedName,
        description: resolvedDescription || null,
        contentType: resolvedContentType,
        contentId: resolvedContentId,
        priceGold: Number(priceGold) || 0,
        stock: Number(stock) != null ? Number(stock) : -1,
      })
      .returning();

    return NextResponse.json({ success: true, data: newItem }, { status: 201 });
  } catch (err) {
    console.error("[Create Establishment Inventory Item Error]:", err);
    return NextResponse.json({ error: "Erro ao adicionar produto" }, { status: 500 });
  }
}
