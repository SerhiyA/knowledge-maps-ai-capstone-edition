import { useCallback, useState } from 'react';
import { courseService } from '@/services/course';
import { agenticPipelineService } from '@/services/agenticPipeline';
import type { ApplyRevisionInput, RevisionPreview } from '@/services/course/types';

interface ApplyResult {
  deletedArticles: number;
  addedNodes: number;
  removedNodes: number;
}

interface UseApplyRevisionArgs {
  onApplied: (result: ApplyResult) => void;
  sessionId?: string | null;
}

export function useApplyRevision({ onApplied, sessionId }: UseApplyRevisionArgs) {
  const [pendingInput, setPendingInput] = useState<ApplyRevisionInput | null>(null);
  const [preview, setPreview] = useState<RevisionPreview | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stage 1: load preview. Short-circuits when there's no impact.
  const requestApply = useCallback(async (input: ApplyRevisionInput) => {
    setIsLoading(true);
    setError(null);
    try {
      const p = await courseService.previewRevision(input);
      const noImpact =
        p.addedNodes === 0 && p.removedNodes === 0 && p.addedEdges === 0 && p.removedEdges === 0;
      if (noImpact) {
        const result = await courseService.applyRevision(input);
        if (sessionId) {
          agenticPipelineService.markSessionConsumed(sessionId).catch(() => {});
        }
        onApplied(result);
        return;
      }
      setPendingInput(input);
      setPreview(p);
    } catch (err: any) {
      setError(err.message || 'Failed to preview revision');
    } finally {
      setIsLoading(false);
    }
  }, [onApplied, sessionId]);

  // Stage 2: user confirmed.
  const confirmApply = useCallback(async () => {
    if (!pendingInput) return;
    setIsLoading(true);
    setError(null);
    try {
      const result = await courseService.applyRevision(pendingInput);
      if (sessionId) {
        agenticPipelineService.markSessionConsumed(sessionId).catch(() => {});
      }
      setPendingInput(null);
      setPreview(null);
      onApplied(result);
    } catch (err: any) {
      setError(err.message || 'Failed to apply revision');
    } finally {
      setIsLoading(false);
    }
  }, [pendingInput, onApplied, sessionId]);

  const cancelApply = useCallback(() => {
    setPendingInput(null);
    setPreview(null);
    setError(null);
  }, []);

  return {
    requestApply,
    confirmApply,
    cancelApply,
    preview,        // when non-null, the dialog should be shown
    isLoading,
    error,
  };
}
