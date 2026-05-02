import type { ReactNode } from 'react';
import { BookOpen, AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface GenerateAllDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeCount: number;
  onConfirm: (mode: 'skip' | 'overwrite') => void;
}

const GenerateAllDialog = ({ open, onOpenChange, nodeCount, onConfirm }: GenerateAllDialogProps) => {
  const handleSkip = () => {
    onConfirm('skip');
    onOpenChange(false);
  };

  const handleOverwrite = () => {
    onConfirm('overwrite');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Generate all articles?</DialogTitle>
          <DialogDescription>
            This will generate articles for {nodeCount} concepts in this course. Articles currently being generated will be skipped.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <ActionOption
            icon={<BookOpen className="h-5 w-5 text-primary" />}
            title="Skip existing"
            description="Only generate articles for concepts that don't have one yet or previously failed."
          />
          <ActionOption
            icon={<AlertTriangle className="h-5 w-5 text-yellow-600" />}
            title="Overwrite all"
            description="Regenerate all articles, including ones that already exist. Previous content will be replaced."
          />
        </div>

        <DialogFooter className="gap-2">
          <Button
            onClick={() => onOpenChange(false)}
            className="rounded-md border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted"
          >
            Cancel
          </Button>
          <Button
            onClick={handleOverwrite}
            className="rounded-md border border-yellow-600/50 bg-background px-4 py-2 text-sm text-yellow-700 hover:bg-yellow-50"
          >
            Overwrite all
          </Button>
          <Button
            onClick={handleSkip}
            className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"
          >
            Skip existing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

interface ActionOptionProps {
  icon: ReactNode;
  title: string;
  description: string;
}

function ActionOption({ icon, title, description }: ActionOptionProps) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3">
      <div className="mt-0.5 flex-shrink-0">{icon}</div>
      <div className="flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground mt-0.5">{description}</p>
      </div>
    </div>
  );
}

export default GenerateAllDialog;
