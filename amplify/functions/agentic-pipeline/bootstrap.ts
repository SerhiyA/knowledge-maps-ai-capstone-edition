import { env } from '$amplify/env/agentic-pipeline';
import { initAmplifyData } from '../_shared/amplifyData';

// Top-level await runs once per Lambda cold start; subsequent imports of this module
// resolve immediately because initAmplifyData is idempotent. Every entry point in
// this Lambda must import this file first.
await initAmplifyData(env);
