import { z } from "zod";

export const missingCharacterSchema = z.object({
  name: z.string().trim().min(2),
  status: z.enum(["active", "missing"]),
  lines: z.array(z.object({ id: z.string(), index: z.number().int().positive(), text: z.string(), isErased: z.boolean(), erasedAt: z.string().optional(), erasedReason: z.string().optional() })),
  equipments: z.tuple([
    z.object({ id: z.string(), slot: z.literal(1), name: z.string(), notes: z.string().optional(), status: z.enum(["active", "lost"]), lostReason: z.string().optional() }),
    z.object({ id: z.string(), slot: z.literal(2), name: z.string(), notes: z.string().optional(), status: z.enum(["active", "lost"]), lostReason: z.string().optional() }),
    z.object({ id: z.string(), slot: z.literal(3), name: z.string(), notes: z.string().optional(), status: z.enum(["active", "lost"]), lostReason: z.string().optional() }),
  ]),
  portraitUrl: z.string().nullable().optional(),
});

export type MissingCharacterData = z.infer<typeof missingCharacterSchema>;
