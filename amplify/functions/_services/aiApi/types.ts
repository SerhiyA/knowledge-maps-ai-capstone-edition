import type { z } from 'zod';
import type { Article, Graph } from './schemas';

export interface SendPromptOptions<T = unknown> {
  fileUrls?: string[];
  /** Optional Zod schema. When provided, the result is parsed and validated against it. */
  schema?: z.ZodSchema<T>;
}

export interface IAiApiService {
  /**
   * Generic prompt → JSON. With a schema, the result is parsed and validated. Without one,
   * the raw parsed JSON is returned (caller is responsible for shape).
   */
  sendPrompt<T = unknown>(prompt: string, opts?: SendPromptOptions<T>): Promise<T>;

  /** Concept-map generation: returns a typed graph. */
  generateGraph(prompt: string, fileUrls?: string[]): Promise<Graph>;

  /** Article generation: returns typed `{ html }`. */
  generateArticle(prompt: string, fileUrls?: string[]): Promise<Article>;
}
