import { useState } from 'react';
import { Save, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MapFlowRenderer from './MapFlowRenderer';
import GenerateAllDialog from './GenerateAllDialog';
import { VerdictBadge, type MapValidation } from './VerdictBadge';
import type { MapNode, MapEdge, NodeStatuses } from './mapFlowLayout';

export type GenerateMode = 'skip' | 'overwrite';

export interface MapCanvasSaveProps {
  label: string;
  isSaving: boolean;
  error?: string | null;
  onSave: () => void;
}

export interface MapCanvasGenerateAllProps {
  isBatchRunning: boolean;
  onGenerateAll: (mode: GenerateMode) => void;
}

interface MapCanvasProps {
  mapJson: string | null;
  validation: MapValidation | null;
  nodeStatuses?: NodeStatuses;
  onNodeClick?: (node: MapNode) => void;
  save?: MapCanvasSaveProps;
  generateAll?: MapCanvasGenerateAllProps;
}

const MapCanvas = ({
  mapJson,
  validation,
  nodeStatuses,
  onNodeClick,
  save,
  generateAll,
}: MapCanvasProps) => {
  const [generateAllOpen, setGenerateAllOpen] = useState(false);

  if (!mapJson) {
    return (
      <div className="flex h-full w-full min-w-0 items-center justify-center bg-white">
        <p className="text-muted-foreground text-lg">Map will be displayed here</p>
      </div>
    );
  }

  let map: { nodes: MapNode[]; edges: MapEdge[] } | null = null;
  try { map = JSON.parse(mapJson); } catch { /* invalid JSON — render empty */ }

  const hasNodes = !!(map && map.nodes.length > 0);
  const showHeader = !!validation || hasNodes;
  const showActions = (generateAll && hasNodes) || !!save;

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-white">
      {showHeader && (
        <div className="flex min-w-0 items-center gap-2 border-b border-border px-6 py-3">
          {validation && <VerdictBadge validation={validation} />}

          {showActions && (
            <div className="ml-auto flex items-center gap-2">
              {generateAll && hasNodes && (
                <Button
                  onClick={() => setGenerateAllOpen(true)}
                  disabled={generateAll.isBatchRunning}
                  className="gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted disabled:opacity-50"
                >
                  {generateAll.isBatchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {generateAll.isBatchRunning ? 'Generating...' : 'Generate All Articles'}
                </Button>
              )}

              {save && (
                <Button
                  onClick={save.onSave}
                  disabled={save.isSaving}
                  className="gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
                >
                  {save.isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {save.isSaving ? 'Saving...' : save.label}
                </Button>
              )}

              {save?.error && <span className="text-xs text-destructive ml-2">{save.error}</span>}
            </div>
          )}
        </div>
      )}

      {map && (
        <div className="min-h-0 min-w-0 flex-1">
          <MapFlowRenderer
            nodes={map.nodes}
            edges={map.edges}
            onNodeClick={onNodeClick}
            nodeStatuses={nodeStatuses}
          />
        </div>
      )}

      {hasNodes && generateAll && (
        <GenerateAllDialog
          open={generateAllOpen}
          onOpenChange={setGenerateAllOpen}
          nodeCount={map!.nodes.length}
          onConfirm={(mode) => generateAll.onGenerateAll(mode)}
        />
      )}
    </div>
  );
};

export default MapCanvas;
