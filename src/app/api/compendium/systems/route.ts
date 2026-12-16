import { NextResponse } from "next/server";
import { compendiumService } from "@/lib/compendium";
import { compendiumError } from "../http";
export async function GET() { try { return NextResponse.json({ success: true, data: await compendiumService.listCompendiumSystems() }); } catch (error) { return compendiumError(error); } }
