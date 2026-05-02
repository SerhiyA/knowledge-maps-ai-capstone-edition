import type { LoadedCourse } from './useLoadCourse';
import type { MapData, MapEdge } from '../components/mapFlowLayout';

/** Convert a loaded course (concept-key based) into the numeric-id MapData shape MapCanvas expects. */
export function buildMapFromCourse(course: LoadedCourse): MapData {
  const { nodes, edges } = course;
  return {
    nodes: nodes.map((n, i) => ({
      id: i + 1,
      label: n.label,
      description: n.description,
    })),
    edges: edges
      .map((e): MapEdge | null => {
        const fromIdx = nodes.findIndex((n) => n.conceptKey === e.from);
        const toIdx = nodes.findIndex((n) => n.conceptKey === e.to);
        if (fromIdx === -1 || toIdx === -1) return null;
        return { from: fromIdx + 1, to: toIdx + 1, label: e.label };
      })
      .filter((e): e is MapEdge => e !== null),
  };
}
