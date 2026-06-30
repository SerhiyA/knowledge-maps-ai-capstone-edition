import { useState, useCallback, useRef } from 'react';
import { Upload, X, FileText, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { FormField } from '@/components/ui/FormField';

export type CreationPhase =
  | { kind: 'idle' }
  | { kind: 'creating' }
  | { kind: 'uploading'; completed: number; total: number }
  | { kind: 'starting' };

interface CreateCourseModalProps {
  open: boolean;
  onCancel: () => void;
  onSubmit: (data: CourseBriefData) => void;
  isSubmitting: boolean;
  creationPhase?: CreationPhase;
}

function phaseLabel(phase: CreationPhase | undefined, fallback: string): string {
  if (!phase || phase.kind === 'idle') return fallback;
  if (phase.kind === 'creating') return 'Creating course...';
  if (phase.kind === 'uploading') return `Uploading ${phase.completed} of ${phase.total}...`;
  return 'Starting analysis...';
}

export interface CourseBriefData {
  name: string;
  description: string;
  focusAreas: string;
  audienceInfo: string;
  files: File[];
  ragMode: 'VECTOR' | 'GRAPH';
}

const TEXT_INPUT_CLASSES = 'w-full rounded-md border border-border bg-background px-3 py-2 text-sm placeholder:text-sm placeholder:font-normal placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary';

const CreateCourseModal = ({ open, onCancel, onSubmit, isSubmitting, creationPhase }: CreateCourseModalProps) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [focusAreas, setFocusAreas] = useState('');
  const [audienceInfo, setAudienceInfo] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [useGraphRag, setUseGraphRag] = useState(false);

  const handleSubmit = () => {
    if (!name.trim()) return;
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      focusAreas: focusAreas.trim(),
      audienceInfo: audienceInfo.trim(),
      files,
      ragMode: useGraphRag ? 'GRAPH' : 'VECTOR',
    });
  };

  const addFiles = useCallback((newFiles: FileList | File[]) => {
    const pdfFiles = Array.from(newFiles).filter((f) => f.type === 'application/pdf');
    setFiles((prev) => [...prev, ...pdfFiles]);
  }, []);

  const removeFile = useCallback((index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }, []);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !isSubmitting) onCancel(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">Create Course</DialogTitle>
          <DialogDescription>Describe the course you want to create and add assets to generate a concept map.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
          <div className="space-y-4">
            <FormField label="Course Name" required>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Machine Learning Fundamentals"
                className={TEXT_INPUT_CLASSES}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField label="Course Description">
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide additional context about the course to help generate a more accurate concept map..."
                className={`${TEXT_INPUT_CLASSES} min-h-[80px]`}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField label="Focus Areas">
              <Textarea
                value={focusAreas}
                onChange={(e) => setFocusAreas(e.target.value)}
                placeholder="e.g., Focus on practical applications, emphasize mathematical foundations, include real-world examples..."
                className={`${TEXT_INPUT_CLASSES} min-h-[80px]`}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField label="Target Audience">
              <Textarea
                value={audienceInfo}
                onChange={(e) => setAudienceInfo(e.target.value)}
                placeholder="e.g., Undergraduate computer science students with basic linear algebra knowledge..."
                className={`${TEXT_INPUT_CLASSES} min-h-[60px]`}
                disabled={isSubmitting}
              />
            </FormField>
          </div>

          <div className="space-y-4">
            <FormField label="Add assets to generate course from (optional)">
              <FileDropzone
                files={files}
                onAddFiles={addFiles}
                onRemove={removeFile}
                disabled={isSubmitting}
              />
            </FormField>

            <FormField label="Retrieval engine">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={useGraphRag}
                  onChange={(e) => setUseGraphRag(e.target.checked)}
                  disabled={isSubmitting}
                />
                <span>Use Graph RAG (experimental)</span>
              </label>
            </FormField>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-border">
          <Button className="border border-border bg-background text-foreground hover:bg-muted" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!name.trim() || isSubmitting}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {isSubmitting ? phaseLabel(creationPhase, 'Creating...') : 'Create Course'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

interface FileDropzoneProps {
  files: File[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemove: (index: number) => void;
  disabled?: boolean;
}

function FileDropzone({ files, onAddFiles, onRemove, disabled }: FileDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) onAddFiles(e.dataTransfer.files);
  }, [onAddFiles]);

  return (
    <>
      <div
        className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-colors min-h-[280px] ${
          dragOver ? 'border-primary bg-primary/5' : 'border-border bg-muted/20'
        }`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
      >
        <Upload className="h-10 w-10 text-muted-foreground/50 mb-3" />
        <p className="text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-primary font-medium hover:underline"
            disabled={disabled}
          >
            Upload files
          </button>
          {' '}or drag and drop
        </p>
        <p className="text-xs text-muted-foreground mt-1">PDF files only, max 100MB</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) onAddFiles(e.target.files); e.target.value = ''; }}
        />
      </div>

      {files.length > 0 && (
        <ul className="mt-3 space-y-2">
          {files.map((file, i) => (
            <FileChip key={i} file={file} onRemove={() => onRemove(i)} disabled={disabled} />
          ))}
        </ul>
      )}
    </>
  );
}

function FileChip({ file, onRemove, disabled }: { file: File; onRemove: () => void; disabled?: boolean }) {
  return (
    <li className="flex items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2">
      <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
      <span className="text-sm text-foreground truncate flex-1">{file.name}</span>
      <button onClick={onRemove} className="text-muted-foreground hover:text-foreground" disabled={disabled}>
        <X className="h-4 w-4" />
      </button>
    </li>
  );
}

export default CreateCourseModal;
