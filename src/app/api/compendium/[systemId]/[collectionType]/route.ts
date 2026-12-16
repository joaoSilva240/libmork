import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/session";
import { compendiumService } from "@/lib/compendium";
import { compendiumError } from "../../http";
type Ctx = { params: Promise<{ systemId: string; collectionType: string }> };
export async function GET(req: NextRequest, { params }: Ctx) { try { const { systemId, collectionType } = await params; const p = req.nextUrl.searchParams; return NextResponse.json({ success: true, data: await compendiumService.listEntries(systemId, collectionType, { q: p.get("q") ?? undefined, origin: (p.get("origin") ?? undefined) as never, campaignId: p.get("campaignId") ?? undefined, tags: p.getAll("tag") }) }); } catch (e) { return compendiumError(e); } }
export async function POST(req: NextRequest, { params }: Ctx) { try { const session = await requireAuth(); if (!session?.user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 }); const { systemId, collectionType } = await params; const body = await req.json(); const data = await compendiumService.createEntry(systemId, collectionType, { ...body, ownerId: session.user.id, origin: body.campaignId ? "campaign_local" : "master_global" }); return NextResponse.json({ success: true, data }, { status: 201 }); } catch (e) { return compendiumError(e); } }
