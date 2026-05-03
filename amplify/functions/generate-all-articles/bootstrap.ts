import { env } from '$amplify/env/generate-all-articles';
import { initAmplifyData } from '../_shared/amplifyData';

await initAmplifyData(env);
