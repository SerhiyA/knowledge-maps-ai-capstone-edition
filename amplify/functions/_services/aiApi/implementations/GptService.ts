// GptService.ts
import OpenAI from 'openai';
import type { IAiApiService } from '../types';
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

const modelSupportsStructureOutput = ['gpt-4o-mini', 'gpt-5-mini'];

const AssetSummary = z.object({
    conceptsSummary: z.string(),
    conceptsRelationships: z.string(),
});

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
        
        if (!resolvedKey) {
            throw new Error('OpenAI API key is not configured');
        }
        console.log('BEFORE OPENAI');
        this.openai = new OpenAI({ apiKey: resolvedKey });
        console.log('AFTER OPENAI');

        this.model = model || 'gemini-2.5-flash';
        console.log(`GptService: Model RECEIVED __: ${this.model}`);
    }

    async sendPrompt(prompt: string, fileUrls?: string[], structuredOutput?: any): Promise<any> {
        try {
            console.log('GptService: Sending prompt:', prompt?.slice(0, 50));
            console.log('GptService: File URLs:', fileUrls?.[0]?.slice(0, 50));
            console.log('GptService: Structured Output:', structuredOutput);

            const inputFiles = (fileUrls || []).map(fileUrl => {
                return {
                    type: "input_file",
                    file_url: fileUrl,
                };
            });

            console.log('GptService: About to call OpenAI API with model:', this.model);
            
            const response = await this.openai.responses.parse({
                model: this.model,
                input: [
                    {
                        role: "user",
                        content: [
                            {
                                type: "input_text",
                                text: prompt,
                            },
                            ...inputFiles as any,
                        ],
                    },
                ],
                max_output_tokens: 24000,
                text: {
                    format: structuredOutput
                },
            });

            console.log('GptService: Response received:', JSON.stringify(response, null, 2));
            console.log('GptService: Parsed output:', JSON.stringify(response?.output_parsed, null, 2));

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
        } catch (error) {
            console.error('GptService: Error in sendPrompt:', error);
            throw error;
        }
    }

    async generateGraph(prompt: string, fileUrls?: string[]): Promise<any> {
        try {
            console.log('GptService: generateGraph called with prompt length:', prompt?.length);
            
            const rootMapResponse = z.object({
                nodes: z.array(MapNode),
                edges: z.array(MapEdge),
            });

            console.log('GptService: Zod schema created successfully');
            
            const structuredOutput = modelSupportsStructureOutput.includes(this.model) ? zodTextFormat(rootMapResponse, "root_map") : {
                type: "json_object"
            };
            
            console.log('GptService: Structured output created:', JSON.stringify(structuredOutput, null, 2));
            
            console.log('GptService: About to call sendPrompt...');
            const result = await this.sendPrompt(prompt, fileUrls, structuredOutput);
            console.log('GptService: generateGraph result:', JSON.stringify(result, null, 2));
            
            return result;
        } catch (error) {
            console.error('GptService: Error in generateGraph:', error);
            console.error('GptService: Error stack:', error instanceof Error ? error.stack : 'No stack trace');
            throw error;
        }
    }

    async generateArticle(prompt: string, fileUrls?: string[]): Promise<any> {
        try {
            console.log('GptService: generateArticle called with prompt length:', prompt?.length);
            const Article = z.object({
                html: z.string()
            });

            const structuredOutput = modelSupportsStructureOutput.includes(this.model) ? zodTextFormat(Article, "article") : {
                type: "json_object"
            };

            console.log('GptService: Structured output created:', JSON.stringify(structuredOutput, null, 2));

            const result = await this.sendPrompt(prompt, fileUrls, structuredOutput);
            console.log('GptService: generateArticle result:', JSON.stringify(result, null, 2));

            return result;
        } catch (error) {
            console.error('GptService: Error in generateArticle:', error);
            throw error;
        }
    }
}
