import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type { z } from 'zod';
import type { IAiApiService, SendPromptOptions } from '../types';
import { ArticleSchema, GraphSchema, type Article, type Graph } from '../schemas';

const modelSupportsStructureOutput = ['gpt-4o-mini', 'gpt-5-mini', 'gpt-5.4-mini'];

export class GptService implements IAiApiService {
  private openai: OpenAI;
  private model: string;

  constructor(apiKey?: string, model?: string) {
    const resolvedKey = apiKey || process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
    if (!resolvedKey) throw new Error('OpenAI API key is not configured');
    this.openai = new OpenAI({ apiKey: resolvedKey });
    this.model = model || 'gpt-5-mini';
  }

  async sendPrompt<T = unknown>(prompt: string, opts: SendPromptOptions<T> = {}): Promise<T> {
    const { fileUrls, schema } = opts;
    const inputFiles = (fileUrls || []).map((fileUrl) => ({
      type: 'input_file',
      file_url: fileUrl,
    }));

    const format = schema && modelSupportsStructureOutput.includes(this.model)
      ? zodTextFormat(schema as z.ZodSchema<unknown>, 'response')
      : { type: schema ? 'json_object' : 'text' as const };

    const response = await this.openai.responses.parse({
      model: this.model,
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: prompt },
            ...(inputFiles as any),
          ],
        },
      ],
      max_output_tokens: 24000,
      text: { format } as any,
    });

    if (response.status === 'incomplete') {
      const reason = (response as any).incomplete_details?.reason || 'unknown';
      throw new Error(`OpenAI response incomplete (${reason}); raise max_output_tokens or lower reasoning effort`);
    }

    if (response.output_parsed) return response.output_parsed as T;
    const text = response.output_text || '';
    if (!text) throw new Error('OpenAI returned empty output');
    const parsed = JSON.parse(text);
    return schema ? (schema.parse(parsed) as T) : (parsed as T);
  }

  async generateGraph(prompt: string, fileUrls?: string[]): Promise<Graph> {
    return this.sendPrompt(prompt, { fileUrls, schema: GraphSchema });
  }

  async generateArticle(prompt: string, fileUrls?: string[]): Promise<Article> {
    return this.sendPrompt(prompt, { fileUrls, schema: ArticleSchema });
  }
}
