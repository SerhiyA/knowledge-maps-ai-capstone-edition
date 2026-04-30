import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, XCircle, AlertTriangle, Save, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import MapFlowRenderer from './MapFlowRenderer';
import GenerateAllDialog from './GenerateAllDialog';

import { saveMapAsCourse } from '../utils/saveMapAsCourse';
import CourseService from '@/services/course/Course.service';

interface MapNode {
  id: number;
  label: string;
  description: string;
}

interface MapCanvasProps {
  mapJson: string | null;
  validationJson: string | null;
  topic?: string;
  onNodeClick?: (node: MapNode) => void;
  sessionId?: string | null;
  vectorStoreId?: string | null;
  assetPaths?: string[];
  compositeMapId?: string | null;
  parentConceptKey?: string | null;
  mapId?: string | null;
  onGenerateAll?: (mode: 'skip' | 'overwrite') => void;
  isBatchRunning?: boolean;
  nodeStatuses?: Record<string, { articleStatus?: string; childMapStatus?: string }>;
  courseId?: string | null;
}

const MapCanvas = ({ mapJson, validationJson, onNodeClick, sessionId, assetPaths, compositeMapId, parentConceptKey, mapId, onGenerateAll, isBatchRunning, nodeStatuses, courseId }: MapCanvasProps) => {
  const navigate = useNavigate();
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [generateAllOpen, setGenerateAllOpen] = useState(false);

  if (!mapJson) {
    return (
      <div className="flex h-full w-full min-w-0 items-center justify-center bg-white">
        <p className="text-muted-foreground text-lg">
          Map will be displayed here
        </p>
      </div>
    );
  }

  let map: { nodes: any[]; edges: any[] } | null = null;
  let validation: any = null;

  try { map = JSON.parse(mapJson); } catch { /* ignore */ }
  try { if (validationJson) validation = JSON.parse(validationJson); } catch { /* ignore */ }

  const isPassed = validation?.verdict === 'PASS';
  const canSave = isPassed || validation?.verdict === 'PATCH';

  const verdictIcon = isPassed
    ? <CheckCircle2 className="h-5 w-5 text-green-600" />
    : validation?.verdict === 'REJECT_STRUCTURAL' || validation?.verdict === 'REJECT_QUALITY'
      ? <XCircle className="h-5 w-5 text-red-600" />
      : <AlertTriangle className="h-5 w-5 text-yellow-600" />;

  const handleSave = async () => {
    if (!map) return;
    setIsSaving(true);
    setSaveError(null);

    try {
      if (compositeMapId && parentConceptKey) {
        // Child map save — add to existing CompositeMap
        const courseService = new CourseService();
        await courseService.saveChildMap({
          compositeMapId,
          parentNodeConceptKey: parentConceptKey,
          nodes: map.nodes,
          edges: map.edges,
        });
        // Reload the page to switch to view mode (child map now exists in DB)
        window.location.reload();
      } else if (courseId) {
        // Root map save — Course already exists, save map artifacts
        await saveMapAsCourse({
          courseId,
          nodes: map.nodes,
          edges: map.edges,
          sessionId,
          assetPaths,
        });
        // Navigate to the course page to switch to view mode
        navigate(`/agentic-course/course/${courseId}`, { replace: true });
      }
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save');
      setIsSaving(false);
    }
  };

  return (
    <div className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-white">
      {/* Header: verdict (if validation) + save/generate-all buttons */}
      {(validation || (map && map.nodes.length > 0)) && (
        <div className="flex min-w-0 items-center gap-2 border-b border-border px-6 py-3">
          {validation && (
            <>
              {verdictIcon}
              <span className="text-sm font-medium">
                Verdict: {validation.verdict}
              </span>
              {validation.tier2 && (
                <span className="hidden lg:inline text-xs text-muted-foreground">
                  {Object.entries(validation.tier2.scores || {})
                    .map(([dim, s]: [string, any]) => `${dim}: ${s.score}/3`)
                    .join(' | ')}
                </span>
              )}
            </>
          )}
          {compositeMapId && mapId && !parentConceptKey && map && map.nodes.length > 0 && onGenerateAll && (
            <Button
              onClick={() => setGenerateAllOpen(true)}
              disabled={isBatchRunning}
              className="ml-auto gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted disabled:opacity-50"
            >
              {isBatchRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {isBatchRunning ? 'Generating...' : 'Generate All Articles'}
            </Button>
          )}
          {canSave && (
            <Button
              onClick={handleSave}
              disabled={isSaving}
              className={cn(
                'gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90',
                !(compositeMapId && mapId && !parentConceptKey && map && map.nodes.length > 0 && onGenerateAll) && 'ml-auto'
              )}
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isSaving ? 'Saving...' : (compositeMapId && parentConceptKey) ? 'Save Child Map' : 'Save as Course'}
            </Button>
          )}
          {saveError && (
            <span className="text-xs text-destructive ml-2">{saveError}</span>
          )}
        </div>
      )}

      {/* Interactive map visualization */}
      {map && (
        <div className="min-h-0 min-w-0 flex-1">
          <MapFlowRenderer nodes={map.nodes} edges={map.edges} onNodeClick={onNodeClick} nodeStatuses={nodeStatuses} />
        </div>
      )}

      {map && map.nodes.length > 0 && onGenerateAll && (
        <GenerateAllDialog
          open={generateAllOpen}
          onOpenChange={setGenerateAllOpen}
          nodeCount={map.nodes.length}
          onConfirm={(mode) => onGenerateAll(mode)}
        />
      )}
    </div>
  );
};

export default MapCanvas;
