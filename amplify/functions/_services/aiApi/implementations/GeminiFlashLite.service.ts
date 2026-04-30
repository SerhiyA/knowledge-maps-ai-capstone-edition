import type { IAiApiService } from '../types';
import { createPartFromUri, createUserContent, GoogleGenAI, Type } from "@google/genai";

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

    async sendPrompt(prompt: string, fileUrls?: string[], structuredOutput?: any): Promise<any> {
        try {
            const pdfBlobs = await Promise.all(fileUrls?.map(this.pdfUrlToBlob) || []);
            console.log('GeminiFlashLiteService: pdfBlobs:', pdfBlobs?.length);

            const myFiles: any[] = await Promise.all(pdfBlobs?.map(pdfBlob => this.ai.files.upload({
                file: pdfBlob,
                config: { mimeType: 'application/pdf' },
            })));
            console.log('GeminiFlashLiteService: Files Uploaded to Gemini:', myFiles?.length);

            const filesPromptsParts = myFiles?.map(myFile => createPartFromUri(myFile?.uri, myFile?.mimeType));
            console.log('GeminiFlashLiteService: filesPromptsParts:', filesPromptsParts);

            const response = await this.ai.models.generateContent({
                model: this.model,
                contents: createUserContent([
                    ...filesPromptsParts,
                    { text: prompt },
                ]),
                config: structuredOutput
            });

            let text = (response?.text || '{}').trim();
            // Strip markdown code fences that Gemini often adds
            const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)\n\s*```/);
            if (fenceMatch) {
                text = fenceMatch[1].trim();
            }
            return JSON.parse(text);
        } catch (error) {
            console.error('GeminiFlashLiteService: Error in sendPromptWithFilesAPI:', error);
            throw error;
        }
    }

    generateGraph(prompt: string, fileUrls?: string[]): Promise<any> {
        try {
            console.log('GeminiFlashLiteService: generateGraph called with prompt length:', prompt?.length);
            const structuredOutput = {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        nodes: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    id: {
                                        type: Type.STRING,
                                    },
                                    label: {
                                        type: Type.STRING,
                                    },
                                    description: {
                                        type: Type.STRING,
                                    }
                                },
                                propertyOrdering: ["id", "label", "description"],
                            }
                        },
                        edges: {
                            type: Type.ARRAY,
                            items: {
                                type: Type.OBJECT,
                                properties: {
                                    from: {
                                        type: Type.STRING,
                                    },
                                    to: {
                                        type: Type.STRING,
                                    },
                                    label: {
                                        type: Type.STRING,
                                    },
                                },
                                propertyOrdering: ["from", "to", "label"],
                            }
                        },
                    },
                    propertyOrdering: ["nodes", "edges"]
                },
            }

            return this.sendPrompt(prompt, fileUrls, structuredOutput);
        } catch (error) {
            console.error('GeminiFlashService: Error in generateGraph:', error);
            throw error;
        }
    }

    async generateArticle(prompt: string, fileUrls?: string[]): Promise<any> {
        try {
            const structuredOutput = {
                responseMimeType: "application/json",
                responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        html: {
                            type: Type.STRING,
                        },
                    },
                },
            }

            return this.sendPrompt(prompt, fileUrls || [], structuredOutput);
        } catch (error) {
            console.error('GptService: Error in generateArticle:', error);
            throw error;
        }
    }
}