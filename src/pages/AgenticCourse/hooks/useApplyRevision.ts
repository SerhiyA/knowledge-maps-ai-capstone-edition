import { useCallback, useState } from 'react';
import { courseService } from '@/services/course';
import type { ApplyRevisionInput } from '@/services/course/types';

interface ApplyResult {
  deletedArticles: number;
  addedNodes: number;
  removedNodes: number;
}

interface UseApplyRevisionArgs {
  onApplied: (result: ApplyResult) => void;
}

export function useApplyRevision({ onApplied }: UseApplyRevisionArgs) {
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = useCallback(async (input: ApplyRevisionInput) => {
    setIsApplying(true);
    setError(null);
    try {
      const result = await courseService.applyRevision(input);
      onApplied(result);
    } catch (err: any) {
      setError(err.message || 'Failed to apply revision');
    } finally {
      setIsApplying(false);
    }
  }, [onApplied]);

  return { apply, isApplying, error };
}
