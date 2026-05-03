import OpenAI from 'openai';
import type { IAiApiService } from '../types';
import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';

const modelSupportsStructureOutput = ['gpt-4o-mini', 'gpt-5-mini'];

const MapNode = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string(),
});

const MapEdge = z.object({
  from: z.string(),
  to: z.string(),
  label: z.string(),
});

export class GptService implements IAiApiService {
  private openai: OpenAI;
  private model: string;

  constructor(apiKey?: string, model?: string) {
    const resolvedKey = apiKey || process.env.OPENAI_API_KEY || process.env.OPEN_API_KEY;
    if (!resolvedKey) throw new Error('OpenAI API key is not configured');
    this.openai = new OpenAI({ apiKey: resolvedKey });
    this.model = model || 'gpt-5-mini';
  }

  async sendPrompt(prompt: string, fileUrls?: string[], structuredOutput?: any): Promise<any> {
    const inputFiles = (fileUrls || []).map((fileUrl) => ({
      type: 'input_file',
      file_url: fileUrl,
    }));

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
      text: { format: structuredOutput },
    });

    // If the model hit max_output_tokens or another stop reason before completing,
    // output_text is truncated and JSON.parse will throw on garbage. Surface a typed
    // error so callers can distinguish budget exhaustion from real parse failures.
    if (response.status === 'incomplete') {
      const reason = (response as any).incomplete_details?.reason || 'unknown';
      throw new Error(`OpenAI response incomplete (${reason}); raise max_output_tokens or lower reasoning effort`);
    }

    if (response.output_parsed) return response.output_parsed;
    const text = response.output_text || '';
    if (!text) throw new Error('OpenAI returned empty output');
    return JSON.parse(text);
  }

  async generateGraph(prompt: string, fileUrls?: string[]): Promise<any> {
    const rootMapResponse = z.object({
      nodes: z.array(MapNode),
      edges: z.array(MapEdge),
    });

    const structuredOutput = modelSupportsStructureOutput.includes(this.model)
      ? zodTextFormat(rootMapResponse, 'root_map')
      : { type: 'json_object' };

    return this.sendPrompt(prompt, fileUrls, structuredOutput);
  }

  async generateArticle(prompt: string, fileUrls?: string[]): Promise<any> {
    const Article = z.object({ html: z.string() });

    const structuredOutput = modelSupportsStructureOutput.includes(this.model)
      ? zodTextFormat(Article, 'article')
      : { type: 'json_object' };

    return this.sendPrompt(prompt, fileUrls, structuredOutput);
  }
}
