import { z } from 'zod';

// Shared structured-output schemas. Both GptService and GeminiFlashLite consume these,
// so the schema is the single source of truth — the implementations translate it to
// each provider's structured-output format internally.

// Architect/Patcher prompts ask the model for numeric ids (matching `PipelineState.MapNode`).
// Keep id/from/to as numbers here — the previous `z.string()` was latent dead-code and
// would have failed Zod parse if anyone had actually called generateGraph.
export const MapNodeSchema = z.object({
  id: z.number(),
  label: z.string(),
  description: z.string(),
});

export const MapEdgeSchema = z.object({
  from: z.number(),
  to: z.number(),
  label: z.string(),
});

export const GraphSchema = z.object({
  nodes: z.array(MapNodeSchema),
  edges: z.array(MapEdgeSchema),
});

export const ArticleSchema = z.object({
  html: z.string(),
});

export type MapNode = z.infer<typeof MapNodeSchema>;
export type MapEdge = z.infer<typeof MapEdgeSchema>;
export type Graph = z.infer<typeof GraphSchema>;
export type Article = z.infer<typeof ArticleSchema>;
