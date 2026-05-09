import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

interface EntityCardProps {
  to: string;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  /**
   * Optional hover-revealed action (e.g., a delete button). Rendered as a
   * sibling of the Link in an absolutely-positioned overlay so clicks don't
   * trigger navigation. Keep it small — the slot is `top-2 right-2` only.
   */
  action?: ReactNode;
}

export function EntityCard({ to, icon, title, subtitle, action }: EntityCardProps) {
  return (
    <div className="group relative">
      <Link
        to={to}
        className="block rounded-md border border-border bg-card p-5 transition-colors hover:bg-muted/40"
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-background">
            {icon}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-card-foreground">{title}</h3>
            {subtitle && (
              <p className="mt-2 line-clamp-2 text-sm leading-6 text-muted-foreground">{subtitle}</p>
            )}
          </div>
        </div>
      </Link>
      {action && (
        <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
          {action}
        </div>
      )}
    </div>
  );
}
