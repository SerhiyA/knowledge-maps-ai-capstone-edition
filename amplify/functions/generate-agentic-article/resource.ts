import { defineFunction, secret } from '@aws-amplify/backend';

export const generateAgenticArticle = defineFunction({
  name: 'generate-agentic-article',
  entry: './handler.ts',
  timeoutSeconds: 900,
  environment: {
    OPEN_API_KEY: secret('OPEN_API_KEY'),
    GEMINI_API_KEY: secret('GEMINI_API_KEY'),
    DEBUG: process.env.DEBUG || '',
  },
  logging: {
    retention: '5 days',
  },
});
