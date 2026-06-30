import { defineFunction, secret } from '@aws-amplify/backend';

export const agenticPipeline = defineFunction({
  name: 'agentic-pipeline',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 900,
  environment: {
    OPEN_API_KEY: secret('OPEN_API_KEY'),
    GEMINI_API_KEY: secret('GEMINI_API_KEY'),
    NEO4J_URI: secret('NEO4J_URI'),
    NEO4J_USERNAME: secret('NEO4J_USERNAME'),
    NEO4J_PASSWORD: secret('NEO4J_PASSWORD'),
    // Placeholder — actual value injected in backend.ts via addPropertyOverride.
    // defineFunction doesn't support referencing CDK-created resources directly.
    // See: https://docs.amplify.aws/react/build-a-backend/functions/modify-resources-with-cdk/
    CHECKPOINT_TABLE_NAME: '',
    DEBUG: process.env.DEBUG || '',
    GRAPH_EXTRACTION_MODEL: process.env.GRAPH_EXTRACTION_MODEL ?? 'gpt-4o-mini',
  },
  logging: {
    retention: '5 days',
  },
});
