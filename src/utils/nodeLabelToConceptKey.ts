/**
 * Re-export from shared location to maintain backward compatibility
 * The actual implementation is in amplify/functions/_shared/utils/nodeLabelToConceptKey.ts
 * This ensures both frontend and backend use the same logic.
 */
export { nodeLabelToConceptKey } from '../../amplify/functions/_shared/utils/nodeLabelToConceptKey';    