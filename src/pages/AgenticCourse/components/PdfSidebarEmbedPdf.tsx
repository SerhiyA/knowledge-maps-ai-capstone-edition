import { FileText, Loader2, AlertCircle } from 'lucide-react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { PDFViewer } from '@embedpdf/react-pdf-viewer';
import { usePdfViewer } from '../hooks/usePdfViewer';

interface PdfSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pdfUrl: string | null;
  fileName: string | null;
  searchText: string | null;
  initialPage?: number;
}

const PdfSidebarEmbedPdf = ({
  open,
  onOpenChange,
  pdfUrl,
  fileName,
  searchText,
  initialPage,
}: PdfSidebarProps) => {
  const { isLoading, hasError, handleReady } = usePdfViewer({ searchText, initialPage });

  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent side="right" modal={false}>
        <div className="flex h-full flex-col">
          <PdfSidebarHeader fileName={fileName} />
          <PdfSidebarBody
            isLoading={isLoading}
            hasError={hasError}
            pdfUrl={pdfUrl}
            fileName={fileName}
            onReady={handleReady}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};

function PdfSidebarHeader({ fileName }: { fileName: string | null }) {
  return (
    <div className="border-b border-border px-6 py-5 pr-12">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold text-foreground truncate">
          {fileName || 'PDF Preview'}
        </h2>
      </div>
    </div>
  );
}

interface PdfSidebarBodyProps {
  isLoading: boolean;
  hasError: boolean;
  pdfUrl: string | null;
  fileName: string | null;
  onReady: Parameters<typeof PDFViewer>[0]['onReady'];
}

function PdfSidebarBody({ isLoading, hasError, pdfUrl, fileName, onReady }: PdfSidebarBodyProps) {
  return (
    <div className="flex-1 overflow-hidden relative">
      {isLoading && pdfUrl && (
        <div className="absolute inset-0 flex items-center justify-center bg-background z-10">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}

      {hasError ? (
        <div className="flex flex-col items-center justify-center h-full text-center px-6">
          <AlertCircle className="h-12 w-12 text-muted-foreground/40 mb-4" />
          <p className="text-sm text-muted-foreground">
            Failed to load PDF preview.
          </p>
        </div>
      ) : !pdfUrl ? (
        <div className="flex flex-col items-center justify-center h-full text-center px-6">
          <AlertCircle className="h-12 w-12 text-muted-foreground/40 mb-4" />
          <p className="text-sm text-muted-foreground">
            We couldn't locate the source file for this citation.
          </p>
        </div>
      ) : pdfUrl ? (
        <PDFViewer
          key={fileName || pdfUrl}
          config={{
            src: pdfUrl,
            search: { showAllResults: true },
            disabledCategories: ['annotation', 'redaction', 'print'],
          }}
          style={{ height: '100%', width: '100%' }}
          onReady={onReady}
        />
      ) : null}
    </div>
  );
}

export default PdfSidebarEmbedPdf;
