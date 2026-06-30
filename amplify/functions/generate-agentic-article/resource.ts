import { defineFunction, secret } from '@aws-amplify/backend';

export const generateAgenticArticle = defineFunction({
  name: 'generate-agentic-article',
  entry: './handler.ts',
  timeoutSeconds: 900,
  environment: {
    OPEN_API_KEY: secret('OPEN_API_KEY'),
    GEMINI_API_KEY: secret('GEMINI_API_KEY'),
    NEO4J_URI: secret('NEO4J_URI'),
    NEO4J_USERNAME: secret('NEO4J_USERNAME'),
    NEO4J_PASSWORD: secret('NEO4J_PASSWORD'),
    DEBUG: process.env.DEBUG || '',
  },
  logging: {
    retention: '5 days',
  },
});
