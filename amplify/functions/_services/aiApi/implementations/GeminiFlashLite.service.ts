import { createPartFromUri, createUserContent, GoogleGenAI, Type } from '@google/genai';
import type { z } from 'zod';
import type { IAiApiService, SendPromptOptions } from '../types';
import { ArticleSchema, GraphSchema, type Article, type Graph } from '../schemas';

// Cap reasoning for Gemini calls. Pipeline uses Gemini for structured-judgment tasks
// (Tier 2 pedagogical eval, Tier 3 source grounding) which don't benefit from extended
// chain-of-thought. Gemini families use different surfaces:
//   - Gemini 3.x: thinkingConfig.thinkingLevel — 'minimal' | 'low' | 'medium' | 'high'
//   - Gemini 2.5: thinkingConfig.thinkingBudget — integer token cap (0 disables, -1 auto)
// SDK 1.16.0 only types thinkingBudget; thinkingLevel forwarded via the REST passthrough.
function buildThinkingConfig(model: string): Record<string, unknown> {
  if (model.startsWith('gemini-3')) return { thinkingLevel: 'low' };
  return { thinkingBudget: 1024 };
}

// Gemini structured-output schemas. Hand-written because Gemini's responseSchema uses
// a different shape than Zod; we keep these in lockstep with the shared Zod schemas.
const GEMINI_GRAPH_SCHEMA = {
  responseMimeType: 'application/json',
  responseSchema: {
    type: Type.OBJECT,
    properties: {
      nodes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            label: { type: Type.STRING },
            description: { type: Type.STRING },
          },
          propertyOrdering: ['id', 'label', 'description'],
        },
      },
      edges: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            from: { type: Type.INTEGER },
            to: { type: Type.INTEGER },
            label: { type: Type.STRING },
          },
          propertyOrdering: ['from', 'to', 'label'],
        },
      },
    },
    propertyOrdering: ['nodes', 'edges'],
  },
};

const GEMINI_ARTICLE_SCHEMA = {
  responseMimeType: 'application/json',
  responseSchema: {
    type: Type.OBJECT,
    properties: {
      html: { type: Type.STRING },
    },
  },
};

const GEMINI_JSON_OBJECT_SCHEMA = {
  responseMimeType: 'application/json',
};

export class GeminiFlashLiteService implements IAiApiService {
  private ai: GoogleGenAI;
  private model: string = 'gemini-2.5-flash-lite';

  constructor(apiKey: string, model: string) {
    this.model = model;
    this.ai = new GoogleGenAI({ apiKey });
  }

  async pdfUrlToBlob(fileUrl: string): Promise<Blob> {
    const response = await fetch(fileUrl);
    return response.blob();
  }

  async sendPrompt<T = unknown>(prompt: string, opts: SendPromptOptions<T> = {}): Promise<T> {
    const { fileUrls, schema } = opts;
    return this.callGemini<T>(prompt, fileUrls, GEMINI_JSON_OBJECT_SCHEMA, schema);
  }

  async generateGraph(prompt: string, fileUrls?: string[]): Promise<Graph> {
    return this.callGemini<Graph>(prompt, fileUrls, GEMINI_GRAPH_SCHEMA, GraphSchema);
  }

  async generateArticle(prompt: string, fileUrls?: string[]): Promise<Article> {
    return this.callGemini<Article>(prompt, fileUrls || [], GEMINI_ARTICLE_SCHEMA, ArticleSchema);
  }

  private async callGemini<T>(
    prompt: string,
    fileUrls: string[] | undefined,
    geminiSchema: Record<string, unknown>,
    zodSchema?: z.ZodSchema<T>,
  ): Promise<T> {
    const pdfBlobs = await Promise.all(fileUrls?.map(this.pdfUrlToBlob) || []);

    const myFiles: any[] = await Promise.all(
      pdfBlobs.map((pdfBlob) =>
        this.ai.files.upload({
          file: pdfBlob,
          config: { mimeType: 'application/pdf' },
        }),
      ),
    );

    const filesPromptsParts = myFiles.map((myFile) => createPartFromUri(myFile?.uri, myFile?.mimeType));

    const response = await this.ai.models.generateContent({
      model: this.model,
      contents: createUserContent([
        ...filesPromptsParts,
        { text: prompt },
      ]),
      config: {
        ...geminiSchema,
        thinkingConfig: buildThinkingConfig(this.model) as any,
      },
    });

    let text = (response?.text || '{}').trim();
    // Strip markdown code fences that Gemini sometimes adds despite the JSON mime type.
    const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/);
    if (fenceMatch) text = fenceMatch[1].trim();

    const parsed = JSON.parse(text);
    return zodSchema ? zodSchema.parse(parsed) : (parsed as T);
  }
}
