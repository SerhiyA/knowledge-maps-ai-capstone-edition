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
      ? citation.quote.replace(/…$/, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 400)
      : null;

    if (pdfSidebarFileRef.current === decodedFileName) {
      setPdfSidebar((prev) => (prev ? { ...prev, searchText, page: citation.pageNumber } : prev));
      return;
    }

    try {
      let cached = assetUrlCache.current[decodedFileName];
      if (!cached) {
        const resolved = await resolveAsset(effectiveCourseId, citation.fileName, decodedFileName);
        if (!resolved) {
          log.warn(`No source file found for citation "${decodedFileName}"`, { rawFileName: citation.fileName });
          setPdfSidebar({
            open: true,
            url: '',
            fileName: `${decodedFileName} (not found)`,
            searchText: null,
          });
          return;
        }
        cached = resolved;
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

  // Resolve a citation file name into a presigned URL.
  //
  // Strategy (in order):
  //   1. CourseAsset DB lookup by exact name, then a basename scan across all rows.
  //   2. Direct S3 path resolution against the deterministic `course-assets/{courseId}/{name}`
  //      convention, trying the decoded and raw forms. This recovers files that exist in S3
  //      but have no CourseAsset row (e.g., the user reloaded between upload and save, so
  //      `saveRootMap` was called with empty `assetPaths` and never wrote the rows).
  //   3. Last-resort scan: any CourseAsset whose name shares the same basename, case-insensitive.
  async function resolveAsset(
    courseId: string,
    rawFileName: string,
    decodedFileName: string,
  ): Promise<{ s3Path: string; presignedUrl: string } | null> {
    // 1a. Direct DB match
    const candidateNames = Array.from(new Set([decodedFileName, rawFileName].filter(Boolean)));
    for (const name of candidateNames) {
      const direct = await courseService.getCourseAssetByName(courseId, name);
      if (direct) {
        const url = await courseService.getPresignedAssetUrl(direct.url);
        return { s3Path: direct.url, presignedUrl: url };
      }
    }

    // 1b. Basename scan across all assets (handles case/encoding drift)
    const all = await courseService.listCourseAssets(courseId);
    const dbMatch = all.find((a) =>
      candidateNames.some((n) => a.name === n || a.name.toLowerCase() === n.toLowerCase()),
    );
    if (dbMatch) {
      const url = await courseService.getPresignedAssetUrl(dbMatch.url);
      return { s3Path: dbMatch.url, presignedUrl: url };
    }

    // 2. Direct S3 lookup against the deterministic path convention.
    for (const name of candidateNames) {
      const path = `course-assets/${courseId}/${name}`;
      const url = await courseService.tryPresignedAssetUrl(path);
      if (url) {
        log.info(`Recovered citation file from S3 without a CourseAsset row: ${path}`);
        return { s3Path: path, presignedUrl: url };
      }
    }

    log.warn(
      `No source file for citation. courseId=${courseId} decoded="${decodedFileName}" raw="${rawFileName}" knownAssets=[${all.map((a) => a.name).join(', ')}]`,
    );
    return null;
  }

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
