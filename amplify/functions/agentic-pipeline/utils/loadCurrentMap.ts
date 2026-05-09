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

interface MinimalAmplifyClient {
  models: {
    Node: {
      listNodeByMapId(
        args: { mapId: string },
        opts?: { nextToken?: string | null },
      ): Promise<{ data: any[]; nextToken?: string | null }>;
    };
    Map: {
      get(args: { id: string }, opts?: any): Promise<{ data: any }>;
    };
  };
}

export async function loadSavedMap(client: MinimalAmplifyClient, mapId: string): Promise<GeneratedMap> {
  // Page through nodes (a map can exceed one page).
  const dbNodes: any[] = [];
  let nextToken: string | null | undefined;
  do {
    const page = await client.models.Node.listNodeByMapId({ mapId }, { nextToken });
    dbNodes.push(...(page.data ?? []));
    nextToken = page.nextToken;
  } while (nextToken);

  if (dbNodes.length === 0) {
    throw new Error(`Saved map ${mapId} has no nodes — cannot revise`);
  }

  // Edges via the Map.get selectionSet (Edge has no GSI).
  const { data: mapWithEdges } = await client.models.Map.get(
    { id: mapId },
    { selectionSet: ['edges.*', 'id'] } as any,
  );
  const dbEdges = (mapWithEdges as any)?.edges ?? [];

  // Deterministic ordering for stable LLM input across loads.
  dbNodes.sort((a, b) => {
    const ta = a.createdAt ?? '';
    const tb = b.createdAt ?? '';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return (a.id ?? '') < (b.id ?? '') ? -1 : 1;
  });

  const conceptKeyToInt = new Map<string, number>();
  const nodes = dbNodes.map((n, i) => {
    const intId = i + 1;
    conceptKeyToInt.set(n.conceptKey, intId);
    return { id: intId, label: n.label, description: n.description ?? '' };
  });

  const edges = dbEdges
    .map((e: any) => {
      const from = conceptKeyToInt.get(e.from);
      const to = conceptKeyToInt.get(e.to);
      if (from == null || to == null) return null;
      return { from, to, label: e.label ?? '' };
    })
    .filter((e: any): e is { from: number; to: number; label: string } => e !== null);

  return { nodes, edges };
}
