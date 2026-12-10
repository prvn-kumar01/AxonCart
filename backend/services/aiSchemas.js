const { z } = require('zod');

const CompareResultSchema = z.object({
  winnerProductId: z.string().min(1),
  winnerReason: z.string().min(1),
  keyDifferences: z
    .array(
      z.object({
        aspect: z.string().min(1),
        summary: z.string().min(1),
        highlights: z.record(z.string(), z.string()).optional().default({}),
      })
    )
    .default([]),
  useCaseVerdicts: z
    .array(
      z.object({
        useCase: z.string().min(1),
        bestProductId: z.string().min(1),
        why: z.string().min(1),
      })
    )
    .default([]),
  valueVerdict: z.string().min(1),
});

const ProductInsightsSchema = z.object({
  bestFitFor: z.array(z.string().min(1)).min(1).max(5),
  skipIf: z.array(z.string().min(1)).min(1).max(5),
  missingInBoxNotes: z.string().min(1),
});

const LoadoutPlanSchema = z.object({
  summary: z.string().min(1),
  slots: z
    .array(
      z.object({
        slotRole: z.string().min(1),
        productId: z.string().min(1),
        reason: z.string().min(1),
      })
    )
    .min(1),
  compatibilityNotes: z.array(z.string()).default([]),
});

const CompatibilityAdviceSchema = z.object({
  summary: z.string().min(1),
  missingEssentials: z.array(z.string()).default([]),
  setupTips: z.array(z.string()).default([]),
});

const VisualSearchIntentSchema = z.object({
  detectedDevice: z.string().min(1),
  category: z.string().optional().default(''),
  brand: z.string().optional().default(''),
  keywords: z.array(z.string().min(1)).min(1).max(8),
  compatibilityNeeds: z.array(z.string()).default([]),
});

const DeviceSupportSchema = z.object({
  quickStartSteps: z.array(z.string().min(1)).min(1).max(6),
  troubleshootingTips: z
    .array(
      z.object({
        issue: z.string().min(1),
        fix: z.string().min(1),
      })
    )
    .default([]),
  answer: z.string().min(1),
});

const LoadoutCritiqueSchema = z.object({
  passed: z.boolean(),
  issues: z.array(z.string()).default([]),
  fixesSummary: z.string().default('All power, port, and budget constraints verified.'),
  suggestedSwapSlotRole: z.string().optional().default(''),
  suggestedSwapProductId: z.string().optional().default(''),
});

const WorkspaceAuditSchema = z.object({
  detectedSetup: z.string().min(1),
  scores: z.object({
    ergonomics: z.number().min(0).max(100),
    chargingPower: z.number().min(0).max(100),
    audioFocus: z.number().min(0).max(100),
    cableReadiness: z.number().min(0).max(100),
  }),
  bottlenecks: z.array(z.string().min(1)).min(1).max(6),
  tiers: z
    .array(
      z.object({
        tierName: z.enum(['Essential Fix', 'Productivity Boost', 'Creator Dream']),
        tagline: z.string().min(1),
        itemIds: z.array(z.string()).default([]),
        reasoning: z.string().min(1),
      })
    )
    .min(1)
    .max(3),
});

const CompareDebateSchema = z.object({
  turns: z
    .array(
      z.object({
        persona: z.string().min(1),
        roleTitle: z.string().min(1),
        focusProductId: z.string().min(1),
        argument: z.string().min(1),
      })
    )
    .min(2)
    .max(4),
  consensusProductId: z.string().min(1),
  confidencePct: z.number().min(50).max(100),
  winningTradeoff: z.string().min(1),
});

function extractJsonObject(rawText) {
  if (!rawText) return null;
  if (typeof rawText === 'object') return rawText;

  const text = String(rawText).trim();
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : text;

  try {
    return JSON.parse(candidate);
  } catch (_err) {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch (_nestedErr) {
        return null;
      }
    }
    return null;
  }
}

function parseJsonWithZod(rawText, schema) {
  const parsedJson = extractJsonObject(rawText);
  if (!parsedJson) {
    return { ok: false, error: 'Unable to parse JSON response' };
  }
  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    return { ok: false, error: result.error.issues?.[0]?.message || 'Schema validation failed' };
  }
  return { ok: true, data: result.data };
}

module.exports = {
  CompareResultSchema,
  ProductInsightsSchema,
  LoadoutPlanSchema,
  LoadoutCritiqueSchema,
  WorkspaceAuditSchema,
  CompareDebateSchema,
  CompatibilityAdviceSchema,
  VisualSearchIntentSchema,
  DeviceSupportSchema,
  extractJsonObject,
  parseJsonWithZod,
};
