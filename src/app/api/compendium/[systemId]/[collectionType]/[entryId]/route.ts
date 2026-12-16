import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { CompendiumRepo } from "@/lib/persistence";
import { compendiumService } from "@/lib/compendium";
import { isMongoConfigured } from "@/lib/db/mongo";
import { compendiumError } from "../../../http";
type Ctx = { params: Promise<{ systemId: string; collectionType: string; entryId: string }> };
export async function GET(_: Request, { params }: Ctx) { try { if (!isMongoConfigured()) return NextResponse.json({ error: "MongoDB indisponível" }, { status: 503 }); const { systemId, collectionType, entryId } = await params; const item = await new CompendiumRepo().findById(entryId); if (!item || item.systemId !== systemId || item.collectionType !== collectionType) return NextResponse.json({ error: "Entrada não encontrada" }, { status: 404 }); return NextResponse.json({ success: true, data: item }); } catch (e) { return compendiumError(e); } }
export async function PATCH(req: Request, { params }: Ctx) { try { const session = await requireAuth(); if (!session?.user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 }); const { entryId } = await params; return NextResponse.json({ success: true, data: await compendiumService.updateEntry(entryId, await req.json()) }); } catch (e) { return compendiumError(e); } }
export async function DELETE(_: Request, { params }: Ctx) { try { const session = await requireAuth(); if (!session?.user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 }); const { entryId } = await params; await compendiumService.deleteEntry(entryId); return NextResponse.json({ success: true }); } catch (e) { return compendiumError(e); } }
