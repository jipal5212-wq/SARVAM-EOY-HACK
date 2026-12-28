import { z } from "zod";
import { buildProblemUrl } from "./codeforces";
import type { EditorialBrief } from "./sarvam";
import { buildSoloStatementText, type SoloProblemInfo } from "./solo";

export const soloEditorialBriefSchema = z.object({
  summary: z.string().max(4000),
  observations: z.array(z.string().max(1500)).max(10),
  algorithm: z.string().max(6000),
  complexity: z.string().max(600),
  pitfalls: z.array(z.string().max(1500)).max(10),
  hintPlan: z.object({
    level1: z.string().max(1500),
    level2: z.string().max(1500),
    level3: z.string().max(1500),
  }),
  generatedAt: z.string().max(80),
  hasStatement: z.boolean(),
});

export const soloProblemContextSchema = z.object({
  contestId: z.number().int().positive().max(1_000_000),
  index: z.string().trim().min(1).max(6).regex(/^[A-Za-z][0-9A-Za-z]{0,5}$/),
  key: z.string().trim().min(2).max(16),
  name: z.string().trim().min(1).max(240),
  rating: z.number().int().min(0).max(5000).default(800),
  tags: z.array(z.string().max(60)).max(20).default([]),
  pastedStatement: z.string().max(14000).default(""),
  structuredStatement: z
    .object({
      id: z.string().max(40),
      contestId: z.number().int().positive(),
      index: z.string().max(8),
      title: z.string().max(240),
      timeLimit: z.string().max(80),
      memoryLimit: z.string().max(80),
      inputMode: z.string().max(80),
      description: z.string().max(14000),
      inputFormat: z.string().max(8000),
      outputFormat: z.string().max(8000),
      examples: z
        .array(z.object({ input: z.string().max(20000), output: z.string().max(20000) }))
        .max(10),
      note: z.string().max(8000),
      source: z.enum(["hf_dataset", "sarvam_web"]),
    })
    .nullable()
    .optional(),
});

export const soloHistoryItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(12000),
});

export const soloContextSchema = z.object({
  problem: soloProblemContextSchema,
  startedAt: z.string().max(80).nullable().optional(),
  demoUnlocked: z.boolean().optional(),
  gaveUp: z.boolean().optional(),
  editorial: soloEditorialBriefSchema.nullable().optional(),
  history: z.array(soloHistoryItemSchema).max(12).optional(),
  runSummary: z.string().max(3000).optional(),
  visionNotes: z.string().max(3000).optional(),
  liveReview: z.string().max(800).optional(),
});

export type SoloContextInput = z.infer<typeof soloContextSchema>;

export function toProblemInfoFromContext(
  p: z.infer<typeof soloProblemContextSchema>
): SoloProblemInfo {
  const index = p.index.toUpperCase();
  const key = `${p.contestId}${index}`;
  return {
    contestId: p.contestId,
    index,
    key,
    name: p.name,
    rating: p.rating,
    tags: p.tags,
    url: buildProblemUrl(p.contestId, index),
    pastedStatement: p.pastedStatement,
    structuredStatement: p.structuredStatement ?? null,
  };
}

export function computeElapsedSeconds(startedAt?: string | null): number {
  if (!startedAt) return 0;
  const ms = Date.parse(startedAt);
  if (!Number.isFinite(ms) || ms > Date.now()) return 0;
  return Math.floor((Date.now() - ms) / 1000);
}

export function buildStatementFromContext(
  p: z.infer<typeof soloProblemContextSchema>
): string {
  return buildSoloStatementText(toProblemInfoFromContext(p));
}

export function toEditorialBriefOrNull(
  raw?: z.infer<typeof soloEditorialBriefSchema> | null
): EditorialBrief | null {
  return raw ?? null;
}
