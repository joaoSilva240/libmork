import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { compendiumService } from "@/lib/compendium";
import { compendiumError } from "../../../../http";
type Ctx = { params: Promise<{ entryId: string }> };
export async function POST(req: NextRequest, { params }: Ctx) { try { const session = await requireAuth(); if (!session?.user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 }); const { entryId } = await params; const body = await req.json(); const data = await compendiumService.cloneEntry(entryId, body.targetOrigin, body.campaignId, session.user.id); return NextResponse.json({ success: true, data }, { status: 201 }); } catch (e) { return compendiumError(e); } }
