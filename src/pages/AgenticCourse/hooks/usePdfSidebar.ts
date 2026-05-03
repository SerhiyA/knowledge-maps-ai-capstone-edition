import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { courseService } from '@/services/course';
import type { SourceCitation } from '@/services/course';
import { Logger } from '@/utils/client-logger';

const log = new Logger('usePdfSidebar');

interface PdfSidebarState {
  open: boolean;
  url: string;
  fileName: string;
  searchText: string | null;
  page?: number;
}

export interface PdfSidebarProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pdfUrl: string;
  fileName: string;
  searchText: string | null;
  initialPage?: number;
}

interface UsePdfSidebarArgs {
  effectiveCourseId: string | null;
}

export function usePdfSidebar({ effectiveCourseId }: UsePdfSidebarArgs) {
  const [pdfSidebar, setPdfSidebar] = useState<PdfSidebarState | null>(null);
  const pdfSidebarFileRef = useRef<string | null>(null);
  const assetUrlCache = useRef<Record<string, { s3Path: string; presignedUrl: string }>>({});

  useEffect(() => {
    pdfSidebarFileRef.current = pdfSidebar?.fileName ?? null;
  }, [pdfSidebar]);

  const handleCitationClick = useCallback(async (citation: SourceCitation) => {
    if (!effectiveCourseId) return;

    const decodedFileName = decodeURIComponent(citation.fileName);
    const searchText = citation.quote
      ? citation.quote.replace(/…$/, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
      : null;

    if (pdfSidebarFileRef.current === decodedFileName) {
      setPdfSidebar((prev) => (prev ? { ...prev, searchText, page: citation.pageNumber } : prev));
      return;
    }

    try {
      let cached = assetUrlCache.current[decodedFileName];
      if (!cached) {
        const asset = await courseService.getCourseAssetByName(effectiveCourseId, decodedFileName);
        if (!asset) return;
        const presignedUrl = await courseService.getPresignedAssetUrl(asset.url);
        cached = { s3Path: asset.url, presignedUrl };
        assetUrlCache.current[decodedFileName] = cached;
      }
      setPdfSidebar({
        open: true,
        url: cached.presignedUrl,
        fileName: decodedFileName,
        searchText,
        page: citation.pageNumber,
      });
    } catch (err) {
      log.error('Failed to load PDF for citation:', err);
    }
  }, [effectiveCourseId]);

  const closePdfSidebar = useCallback(() => setPdfSidebar(null), []);

  const pdfSidebarProps = useMemo<PdfSidebarProps | null>(() => {
    if (!pdfSidebar) return null;
    return {
      open: pdfSidebar.open,
      onOpenChange: (open) => { if (!open) closePdfSidebar(); },
      pdfUrl: pdfSidebar.url,
      fileName: pdfSidebar.fileName,
      searchText: pdfSidebar.searchText,
      initialPage: pdfSidebar.page,
    };
  }, [pdfSidebar, closePdfSidebar]);

  return { pdfSidebarProps, handleCitationClick };
}
