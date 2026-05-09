import type { RevisionPreview } from '@/services/course/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';

interface ApplyRevisionDialogProps {
  preview: RevisionPreview | null;   // null → dialog closed
  isApplying: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

function buildSummary(preview: RevisionPreview): string {
  const parts: string[] = [];
  if (preview.addedNodes > 0) parts.push(`add ${preview.addedNodes} node${preview.addedNodes === 1 ? '' : 's'}`);
  if (preview.removedNodes > 0) parts.push(`remove ${preview.removedNodes} node${preview.removedNodes === 1 ? '' : 's'}`);
  if (preview.addedEdges > 0) parts.push(`add ${preview.addedEdges} edge${preview.addedEdges === 1 ? '' : 's'}`);
  if (preview.removedEdges > 0) parts.push(`remove ${preview.removedEdges} edge${preview.removedEdges === 1 ? '' : 's'}`);
  let summary = parts.length ? `This will ${parts.join(', ')}.` : 'No structural changes.';
  if (preview.articlesToDelete > 0) {
    summary += ` ${preview.articlesToDelete} article${preview.articlesToDelete === 1 ? '' : 's'} will be permanently deleted.`;
  }
  return summary;
}

export function ApplyRevisionDialog({ preview, isApplying, error, onConfirm, onCancel }: ApplyRevisionDialogProps) {
  if (!preview) return null;
  const destructive = preview.articlesToDelete > 0 || preview.removedNodes > 0;
  return (
    <ConfirmDialog
      open={true}
      onOpenChange={(o) => { if (!o) onCancel(); }}
      title="Apply revision?"
      description={buildSummary(preview)}
      confirmLabel="Apply changes"
      cancelLabel="Cancel"
      destructive={destructive}
      isConfirming={isApplying}
      error={error}
      onConfirm={onConfirm}
    />
  );
}
