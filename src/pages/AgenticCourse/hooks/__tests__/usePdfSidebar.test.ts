import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const getCourseAssetByName = vi.fn();
const listCourseAssets = vi.fn();
const getPresignedAssetUrl = vi.fn();
const tryPresignedAssetUrl = vi.fn();
vi.mock('@/services/course', () => ({
  courseService: {
    getCourseAssetByName: (...args: any[]) => getCourseAssetByName(...args),
    listCourseAssets: (...args: any[]) => listCourseAssets(...args),
    getPresignedAssetUrl: (...args: any[]) => getPresignedAssetUrl(...args),
    tryPresignedAssetUrl: (...args: any[]) => tryPresignedAssetUrl(...args),
  },
}));

import { usePdfSidebar } from '../usePdfSidebar';

describe('usePdfSidebar.handleCitationClick', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listCourseAssets.mockResolvedValue([]);
    tryPresignedAssetUrl.mockResolvedValue(null);
  });

  it('opens the sidebar with the resolved presigned URL when the asset exists', async () => {
    getCourseAssetByName.mockResolvedValue({ id: 'a1', name: 'doc.pdf', url: 'course-assets/c1/doc.pdf' });
    getPresignedAssetUrl.mockResolvedValue('https://s3/signed.pdf');

    const { result } = renderHook(() => usePdfSidebar({ effectiveCourseId: 'c1' }));
    await act(async () => {
      await result.current.handleCitationClick({ fileName: 'doc.pdf', pageNumber: 5, quote: 'hello' });
    });

    await waitFor(() => {
      expect(result.current.pdfSidebarProps).not.toBeNull();
    });
    expect(result.current.pdfSidebarProps).toMatchObject({
      open: true,
      pdfUrl: 'https://s3/signed.pdf',
      fileName: 'doc.pdf',
      initialPage: 5,
    });
  });

  it('opens the sidebar in an error state when the asset cannot be found, so the click is not a silent no-op', async () => {
    getCourseAssetByName.mockResolvedValue(null);
    listCourseAssets.mockResolvedValue([]);

    const { result } = renderHook(() => usePdfSidebar({ effectiveCourseId: 'c1' }));
    await act(async () => {
      await result.current.handleCitationClick({ fileName: 'missing.pdf', pageNumber: 1, quote: 'q' });
    });

    await waitFor(() => {
      expect(result.current.pdfSidebarProps).not.toBeNull();
    });
    expect(result.current.pdfSidebarProps?.open).toBe(true);
    expect(result.current.pdfSidebarProps?.pdfUrl).toBe('');
    expect(result.current.pdfSidebarProps?.fileName).toContain('missing.pdf');
  });

  it('falls back to S3 path directly when no CourseAsset row exists (e.g. reload between upload and save)', async () => {
    // Simulate: file uploaded to S3 but row was never written because save ran with empty assetPaths.
    getCourseAssetByName.mockResolvedValue(null);
    listCourseAssets.mockResolvedValue([]);
    tryPresignedAssetUrl.mockImplementation(async (path: string) => {
      if (path === 'course-assets/c1/doc.pdf') return 'https://s3/signed-from-path.pdf';
      return null;
    });

    const { result } = renderHook(() => usePdfSidebar({ effectiveCourseId: 'c1' }));
    await act(async () => {
      await result.current.handleCitationClick({ fileName: 'doc.pdf', pageNumber: 2, quote: 'q' });
    });

    await waitFor(() => {
      expect(result.current.pdfSidebarProps).not.toBeNull();
    });
    expect(result.current.pdfSidebarProps?.pdfUrl).toBe('https://s3/signed-from-path.pdf');
    expect(result.current.pdfSidebarProps?.fileName).toBe('doc.pdf');
  });

  it('falls back to a basename match when the exact name is not stored', async () => {
    // Citation comes back with URL-encoded name; CourseAsset row stored the decoded name.
    getCourseAssetByName.mockResolvedValue(null);
    listCourseAssets.mockResolvedValue([
      { id: 'a1', name: 'My File.pdf', url: 'course-assets/c1/My%20File.pdf' },
    ]);
    getPresignedAssetUrl.mockResolvedValue('https://s3/signed.pdf');

    const { result } = renderHook(() => usePdfSidebar({ effectiveCourseId: 'c1' }));
    await act(async () => {
      await result.current.handleCitationClick({ fileName: 'My%20File.pdf', quote: 'q' });
    });

    await waitFor(() => {
      expect(result.current.pdfSidebarProps).not.toBeNull();
    });
    expect(result.current.pdfSidebarProps?.pdfUrl).toBe('https://s3/signed.pdf');
  });
});
