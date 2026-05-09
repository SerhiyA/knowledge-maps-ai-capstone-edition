import { useState } from 'react';
import { Save, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import MapFlowRenderer from './MapFlowRenderer';
import GenerateAllDialog from './GenerateAllDialog';
import { VerdictBadge, type MapValidation } from './VerdictBadge';
import type { MapData, MapNode, NodeStatuses } from './mapFlowLayout';

export type GenerateMode = 'skip' | 'overwrite';

export interface MapCanvasSaveProps {
  label: string;
  isSaving: boolean;
  error?: string | null;
  onSave: () => void;
  // New for Phase 2 saved-map drafts.
  mode?: 'create' | 'apply';
  onDiscard?: () => void;
}

export interface MapCanvasGenerateAllProps {
  isBatchRunning: boolean;
  onGenerateAll: (mode: GenerateMode) => void;
}

interface MapCanvasProps {
  map: MapData | null;
  validation: MapValidation | null;
  nodeStatuses?: NodeStatuses;
  onNodeClick?: (node: MapNode) => void;
  save?: MapCanvasSaveProps;
  generateAll?: MapCanvasGenerateAllProps;
}

const MapCanvas = ({
  map,
  validation,
  nodeStatuses,
  onNodeClick,
  save,
  generateAll,
}: MapCanvasProps) => {
  const [generateAllOpen, setGenerateAllOpen] = useState(false);

  if (!map) {
    return (
      <div className="flex h-full w-full min-w-0 items-center justify-center bg-white">
        <p className="text-muted-foreground text-lg">Map will be displayed here</p>
      </div>
    );
  }

  const hasNodes = map.nodes.length > 0;
  const showHeader = !!validation || hasNodes;
  const showActions = (generateAll && hasNodes) || !!save;

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-white">
      {showHeader && (
        <div className="flex min-w-0 items-center gap-2 border-b border-border px-6 py-3">
          {validation && <VerdictBadge validation={validation} />}
          {save?.mode === 'apply' && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
              Unsaved revision
            </span>
          )}

          {showActions && (
            <div className="ml-auto flex items-center gap-2">
              {generateAll && hasNodes && (
                <GenerateAllButton
                  isBatchRunning={generateAll.isBatchRunning}
                  onClick={() => setGenerateAllOpen(true)}
                />
              )}
              {save && save.mode === 'apply' ? (
                <>
                  <Button
                    onClick={save.onDiscard}
                    disabled={save.isSaving}
                    className="gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted"
                  >
                    Discard
                  </Button>
                  <SaveButton {...save} />
                </>
              ) : save && (
                <SaveButton {...save} />
              )}
              {save?.error && <span className="text-xs text-destructive ml-2">{save.error}</span>}
            </div>
          )}
        </div>
      )}

      <div className="min-h-0 min-w-0 flex-1">
        <MapFlowRenderer
          nodes={map.nodes}
          edges={map.edges}
          onNodeClick={onNodeClick}
          nodeStatuses={nodeStatuses}
        />
      </div>

      {hasNodes && generateAll && (
        <GenerateAllDialog
          open={generateAllOpen}
          onOpenChange={setGenerateAllOpen}
          nodeCount={map.nodes.length}
          onConfirm={(mode) => generateAll.onGenerateAll(mode)}
        />
      )}
    </div>
  );
};

function GenerateAllButton({
  isBatchRunning,
  onClick,
}: {
  isBatchRunning: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      onClick={onClick}
      disabled={isBatchRunning}
      className="gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted disabled:opacity-50"
    >
      {isBatchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
      {isBatchRunning ? 'Generating...' : 'Generate All Articles'}
    </Button>
  );
}

function SaveButton({ label, isSaving, onSave }: MapCanvasSaveProps) {
  return (
    <Button
      onClick={onSave}
      disabled={isSaving}
      className="gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
    >
      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
      {isSaving ? 'Saving...' : label}
    </Button>
  );
}

export default MapCanvas;
