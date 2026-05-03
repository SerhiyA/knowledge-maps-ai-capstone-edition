import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { getAmplifyDataClientConfig } from '@aws-amplify/backend/function/runtime';
import type { Schema } from '../../../data/resource';

type AmplifyClient = ReturnType<typeof generateClient<Schema>>;

let client: AmplifyClient | null = null;

/**
 * Configures Amplify and generates the data client. Call once per Lambda from a
 * `bootstrap.ts` module that knows the lambda-specific `env`. Idempotent — subsequent
 * calls are no-ops, so it's safe to import bootstrap from multiple entry points.
 */
export async function initAmplifyData(env: AmplifyFunctionEnv): Promise<void> {
  if (client) return;
  const { resourceConfig, libraryOptions } = await getAmplifyDataClientConfig(env);
  Amplify.configure(resourceConfig, libraryOptions);
  client = generateClient<Schema>();
}

/**
 * Returns the Amplify data client. Throws if `initAmplifyData(env)` hasn't run yet —
 * which means a consumer was imported before the lambda's `bootstrap.ts`. Surface
 * the bug instead of silently returning a half-configured client.
 */
export function getAmplifyDataClient(): AmplifyClient {
  if (!client) {
    throw new Error(
      'Amplify data client not initialized. Each Lambda must import its bootstrap module before any code that calls getAmplifyDataClient().',
    );
  }
  return client;
}
