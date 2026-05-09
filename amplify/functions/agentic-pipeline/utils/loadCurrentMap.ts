import type { GeneratedMap } from '../graph/state';

export interface SessionWithMap {
  resultMapJson?: string | null;
}

export function loadTransientMap(session: SessionWithMap): GeneratedMap {
  if (!session.resultMapJson) {
    throw new Error('No current map on session: cannot revise without a generated map');
  }
  const parsed = JSON.parse(session.resultMapJson);
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Session resultMapJson is not a GeneratedMap');
  }
  return parsed as GeneratedMap;
}
