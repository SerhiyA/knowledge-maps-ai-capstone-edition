import { isRagMode, type RagMode } from '../../_services/vectorStore';

/**
 * Resolves the ragMode for a new pipeline run (handleStart).
 *
 * Priority:
 * 1. Explicit mutation arg (root-create path — frontend always sends this).
 * 2. Persisted Course.ragMode (child-map path — mutation arg is absent, but the
 *    root run already wrote the correct mode to the Course record via resolveVectorStore).
 * 3. 'VECTOR' default.
 */
export function resolveStartRagMode(argRagMode: unknown, courseRagMode: unknown): RagMode {
  if (isRagMode(argRagMode)) return argRagMode;
  if (isRagMode(courseRagMode)) return courseRagMode;
  return 'VECTOR';
}
