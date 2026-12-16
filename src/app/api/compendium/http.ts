import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CompendiumForbiddenError, CompendiumNotFoundError, CompendiumUnavailableError, CompendiumValidationError } from "@/lib/compendium";
export function compendiumError(error: unknown) {
  const status = error instanceof CompendiumUnavailableError ? 503 : error instanceof CompendiumForbiddenError ? 403 : error instanceof CompendiumNotFoundError ? 404 : error instanceof CompendiumValidationError || error instanceof ZodError ? 400 : 500;
  return NextResponse.json({ error: error instanceof Error ? error.message : "Erro interno" }, { status });
}
