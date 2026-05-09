import { CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';

export type Verdict = 'PASS' | 'PATCH' | 'REJECT_STRUCTURAL' | 'REJECT_QUALITY' | string;

export interface MapValidation {
  verdict: Verdict;
  tier2?: {
    scores?: Record<string, { score: number }>;
  };
}

interface VerdictBadgeProps {
  validation: MapValidation;
}

function VerdictIcon({ verdict }: { verdict: Verdict }) {
  if (verdict === 'PASS') return <CheckCircle2 className="h-5 w-5 text-green-600" />;
  if (verdict === 'REJECT_STRUCTURAL' || verdict === 'REJECT_QUALITY') {
    return <XCircle className="h-5 w-5 text-red-600" />;
  }
  return <AlertTriangle className="h-5 w-5 text-yellow-600" />;
}

export function VerdictBadge({ validation }: VerdictBadgeProps) {
  return (
    <>
      <VerdictIcon verdict={validation.verdict} />
      <span className="text-sm font-medium">Verdict: {validation.verdict}</span>
    </>
  );
}
