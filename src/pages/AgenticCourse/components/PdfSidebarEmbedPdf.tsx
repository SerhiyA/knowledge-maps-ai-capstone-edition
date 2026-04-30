import { useState, useEffect, useRef, useCallback } from 'react';
import { FileText, Loader2, AlertCircle } from 'lucide-react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { PDFViewer } from '@embedpdf/react-pdf-viewer';
import type {
  PluginRegistry,
  SearchCapability,
  ScrollCapability,
} from '@embedpdf/react-pdf-viewer';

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
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const registryRef = useRef<PluginRegistry | null>(null);
  const prevSearchText = useRef<string | null>(null);

  const getScrollCap = useCallback((registry: PluginRegistry) => {
    const scrollPlugin = registry.getCapabilityProvider('scroll');
    if (!scrollPlugin) return null;
    return (scrollPlugin as any).provides?.() as ScrollCapability | null;
  }, []);

  const performSearch = useCallback(async (registry: PluginRegistry, text: string | null, page?: number) => {
    try {
      const searchPlugin = registry.getCapabilityProvider('search');
      if (!searchPlugin) return;
      const searchCap = (searchPlugin as any).provides?.() as SearchCapability | undefined;
      console.log('SEARCH CAP', searchCap, 'text', text)
      if (!searchCap) return;

      if (text) {
        searchCap.startSearch();
        console.log('SEARCH STARTED')

        const task = searchCap.searchAllPages(text);
        console.log('BEFORE PROMISE')
        const results = await task.toPromise();
        console.log(results, 'RESULTS')

        if (results?.results?.length > 0) {
          const firstResult = results.results[0];
          const targetPage = firstResult.pageIndex + 1;
          const scrollCap = getScrollCap(registry);
          scrollCap?.scrollToPage({ pageNumber: targetPage });
          searchCap.goToResult(0);
        }
      } else if (page && page > 1) {
        const scrollCap = getScrollCap(registry);
        scrollCap?.scrollToPage({ pageNumber: page });
      }
    } catch {
      // search/scroll not ready yet
    }
  }, [getScrollCap]);

  const handleReady = useCallback((registry: PluginRegistry) => {
    registryRef.current = registry;
    setIsLoading(false);
    setHasError(false);

    if (searchText || (initialPage && initialPage > 1)) {
      setTimeout(() => {
        performSearch(registry, searchText, initialPage);
      }, 500);
    }
  }, [searchText, initialPage, performSearch]);

  useEffect(() => {
    if (!registryRef.current) return;
    if (searchText === prevSearchText.current) return;
    prevSearchText.current = searchText;
    performSearch(registryRef.current, searchText, initialPage);
  }, [searchText, initialPage, performSearch]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent side="right" modal={false}>
        <div className="flex h-full flex-col">
          <div className="border-b border-border px-6 py-5 pr-12">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <h2 className="text-sm font-semibold text-foreground truncate">
                {fileName || 'PDF Preview'}
              </h2>
            </div>
          </div>

          <div className="flex-1 overflow-hidden relative">
            {isLoading && (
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
            ) : pdfUrl ? (
              <PDFViewer
                key={fileName || pdfUrl}
                config={{
                  src: pdfUrl,
                  search: { showAllResults: true },
                  disabledCategories: ['annotation', 'redaction', 'print'],
                }}
                style={{ height: '100%', width: '100%' }}
                onReady={handleReady}
              />
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default PdfSidebarEmbedPdf;
