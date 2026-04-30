import { defineFunction, secret } from '@aws-amplify/backend';

export const agenticPipeline = defineFunction({
  name: 'agentic-pipeline',
  entry: './handler.ts',
  resourceGroupName: 'data',
  timeoutSeconds: 900,
  environment: {
    OPEN_API_KEY: secret('OPEN_API_KEY'),
    GEMINI_API_KEY: secret('GEMINI_API_KEY'),
    // Placeholder — actual value injected in backend.ts via addPropertyOverride.
    // defineFunction doesn't support referencing CDK-created resources directly.
    // See: https://docs.amplify.aws/react/build-a-backend/functions/modify-resources-with-cdk/
    CHECKPOINT_TABLE_NAME: '',
    DEBUG: process.env.DEBUG || '',
  },
  logging: {
    retention: '5 days',
  },
});
