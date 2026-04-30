import { defineFunction, secret } from '@aws-amplify/backend';

export const generateAllArticles = defineFunction({
  name: 'generate-all-articles',
  entry: './handler.ts',
  timeoutSeconds: 900,
  environment: {
    OPEN_API_KEY: secret('OPEN_API_KEY'),
    GEMINI_API_KEY: secret('GEMINI_API_KEY'),
    BATCH_ARTICLE_CONCURRENCY: '3',
    DEBUG: process.env.DEBUG || '',
  },
  logging: {
    retention: '5 days',
  },
});
