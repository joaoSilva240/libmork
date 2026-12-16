import type { PluginCompendiumManifest } from "@libmork/sdk";

const common = { type: "object", properties: { name: { type: "string", minLength: 1 }, description: { type: "string" } }, required: ["name"], additionalProperties: true };

export const BUILTIN_COMPENDIUM_MANIFESTS: PluginCompendiumManifest[] = [
  ["skills", "Perícias", { ...common, properties: { ...common.properties, keyAttribute: { type: "string" }, rollExpression: { type: "string" } } }],
  ["spells", "Magias", { ...common, properties: { ...common.properties, circle: { type: "integer", minimum: 0 }, manaCost: { type: "number", minimum: 0 }, castingTime: { type: "string" }, range: { type: "string" } } }],
  ["items", "Itens", { ...common, properties: { ...common.properties, qualityDescription: { type: "string" }, counterpointDescription: { type: "string" }, tags: { type: "array", items: { type: "string" } } } }],
  ["conditions", "Condições", common], ["attacks", "Ataques", { ...common, properties: { ...common.properties, attackExpression: { type: "string" }, damageExpression: { type: "string" }, damageType: { type: "string" } } }],
  ["classes", "Classes", common], ["class-features", "Habilidades de Classe", common], ["races", "Raças", common], ["npcs", "NPCs", common],
].map(([collectionType, label, itemSchema]) => ({ collectionType: collectionType as string, label: label as string, itemSchema: itemSchema as Record<string, unknown> }));

export const builtinCompendiumManifests = BUILTIN_COMPENDIUM_MANIFESTS;
