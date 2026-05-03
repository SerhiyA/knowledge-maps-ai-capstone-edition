interface IAiApiService {
  sendPrompt(prompt: string, fileUrls?: string[], structuredOutput?: any): Promise<any>;
  generateGraph(prompt: string, fileUrls?: string[]): Promise<any>;
  generateArticle(prompt: string, fileUrls?: string[]): Promise<any>;
}

export type { IAiApiService };
