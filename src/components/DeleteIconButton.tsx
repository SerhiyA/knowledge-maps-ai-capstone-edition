import { Trash2 } from 'lucide-react';

interface DeleteIconButtonProps {
  ariaLabel: string;
  onClick: () => void;
}

/**
 * Subtle trash icon meant to live in `EntityCard`'s `action` slot.
 * Stops both default and propagation so the click doesn't trigger the
 * card's underlying Link navigation.
 */
export function DeleteIconButton({ ariaLabel, onClick }: DeleteIconButtonProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClick(); }}
      className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}
