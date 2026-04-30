import { defineStorage } from '@aws-amplify/backend';
import { agenticPipeline } from '../functions/agentic-pipeline/resource';

export const storage = defineStorage({
  name: 'course-assets',
  access: (allow) => ({
    'course-assets/{entity_id}/*': [
      allow.authenticated.to(['read', 'write', 'delete']),
      allow.resource(agenticPipeline).to(['read']),
    ],
  }),
});
