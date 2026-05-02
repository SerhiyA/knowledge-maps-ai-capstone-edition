import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  PluginRegistry,
  ScrollCapability,
  SearchCapability,
} from '@embedpdf/react-pdf-viewer';

interface UsePdfViewerArgs {
  searchText: string | null;
  initialPage?: number;
}

interface UsePdfViewerResult {
  isLoading: boolean;
  hasError: boolean;
  handleReady: (registry: PluginRegistry) => void;
}

function getScrollCap(registry: PluginRegistry): ScrollCapability | null {
  const scrollPlugin = registry.getCapabilityProvider('scroll');
  if (!scrollPlugin) return null;
  return (scrollPlugin as any).provides?.() as ScrollCapability | null;
}

async function performSearch(registry: PluginRegistry, text: string | null, page?: number) {
  try {
    const searchPlugin = registry.getCapabilityProvider('search');
    if (!searchPlugin) return;
    const searchCap = (searchPlugin as any).provides?.() as SearchCapability | undefined;
    if (!searchCap) return;

    if (text) {
      searchCap.startSearch();
      const task = searchCap.searchAllPages(text);
      const results = await task.toPromise();

      if (results?.results?.length > 0) {
        const firstResult = results.results[0];
        const targetPage = firstResult.pageIndex + 1;
        getScrollCap(registry)?.scrollToPage({ pageNumber: targetPage });
        searchCap.goToResult(0);
      }
    } else if (page && page > 1) {
      getScrollCap(registry)?.scrollToPage({ pageNumber: page });
    }
  } catch {
    // search/scroll not ready yet
  }
}

export function usePdfViewer({ searchText, initialPage }: UsePdfViewerArgs): UsePdfViewerResult {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const registryRef = useRef<PluginRegistry | null>(null);
  const prevSearchText = useRef<string | null>(null);

  const handleReady = useCallback((registry: PluginRegistry) => {
    registryRef.current = registry;
    setIsLoading(false);
    setHasError(false);

    if (searchText || (initialPage && initialPage > 1)) {
      setTimeout(() => {
        performSearch(registry, searchText, initialPage);
      }, 500);
    }
  }, [searchText, initialPage]);

  useEffect(() => {
    if (!registryRef.current) return;
    if (searchText === prevSearchText.current) return;
    prevSearchText.current = searchText;
    performSearch(registryRef.current, searchText, initialPage);
  }, [searchText, initialPage]);

  return { isLoading, hasError, handleReady };
}
