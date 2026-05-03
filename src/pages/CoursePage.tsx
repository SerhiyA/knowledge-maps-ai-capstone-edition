import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, FileText, GitBranch, Loader2, Map } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EntityCard } from '@/components/EntityCard';
import { PageContainer } from '@/components/PageContainer';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DeleteIconButton } from '@/components/DeleteIconButton';
import { courseService } from '@/services/course';
import type { CourseAsset } from '@/services/course';
import { Logger } from '@/utils/client-logger';
import type { Schema } from '../../amplify/data/resource';

const log = new Logger('CoursePage');

type Course = Schema['Course']['type'];
type CompositeMap = Schema['CompositeMap']['type'];

function CoursePageLoading() {
  return (
    <div className="flex h-[calc(100vh-75px)] items-center justify-center">
      <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
    </div>
  );
}

function CoursePageError({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <BackToDashboardLink />
      <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        {message}
      </div>
    </div>
  );
}

function BackToDashboardLink() {
  return (
    <Button asChild variant="ghost" className="mb-6 gap-2 rounded-md">
      <Link to="/dashboard">
        <ArrowLeft className="h-4 w-4" />
        Dashboard
      </Link>
    </Button>
  );
}

function CoursePageHeader({ course }: { course: Course }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{course.name}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          {course.description || 'No description provided.'}
        </p>
      </div>
      <Button asChild className="gap-2 rounded-md">
        <Link to={`/agentic-course/course/${course.id}`}>
          <Map className="h-4 w-4" />
          Open workspace
        </Link>
      </Button>
    </div>
  );
}

interface CompositeMapSectionProps {
  courseId: string;
  maps: CompositeMap[];
  onRequestDelete: (map: CompositeMap) => void;
}

function CompositeMapSection({ courseId, maps, onRequestDelete }: CompositeMapSectionProps) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Concept maps</h2>
      {maps.length === 0
        ? <EmptyMapsState />
        : <CompositeMapGrid courseId={courseId} maps={maps} onRequestDelete={onRequestDelete} />}
    </section>
  );
}

function EmptyMapsState() {
  return (
    <div className="rounded-md border border-dashed border-border px-6 py-10 text-center">
      <GitBranch className="mx-auto h-9 w-9 text-muted-foreground/50" />
      <h3 className="mt-3 font-medium">No map saved yet</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        If generation is still running, open the workspace to continue or save the generated map.
      </p>
    </div>
  );
}

function CompositeMapGrid({ courseId, maps, onRequestDelete }: CompositeMapSectionProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {maps.map((map) => (
        <EntityCard
          key={map.id}
          to={`/agentic-course/course/${courseId}`}
          icon={<GitBranch className="h-5 w-5" />}
          title={map.name}
          subtitle={`Root: ${map.rootMapConceptKey || 'not set'}`}
          action={
            <DeleteIconButton
              ariaLabel={`Delete ${map.name}`}
              onClick={() => onRequestDelete(map)}
            />
          }
        />
      ))}
    </div>
  );
}

interface AssetsSectionProps {
  assets: CourseAsset[];
  onOpen: (asset: CourseAsset) => void;
  openingAssetId: string | null;
}

function AssetsSection({ assets, onOpen, openingAssetId }: AssetsSectionProps) {
  if (assets.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Assets</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {assets.map((asset) => (
          <AssetCard
            key={asset.id}
            asset={asset}
            isOpening={openingAssetId === asset.id}
            onOpen={() => onOpen(asset)}
          />
        ))}
      </div>
    </section>
  );
}

interface AssetCardProps {
  asset: CourseAsset;
  isOpening: boolean;
  onOpen: () => void;
}

function AssetCard({ asset, isOpening, onOpen }: AssetCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={isOpening}
      className="group flex w-full items-start gap-3 rounded-md border border-border bg-card p-5 text-left transition-colors hover:bg-muted/40 disabled:opacity-60"
    >
      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-background">
        <FileText className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-base font-semibold text-card-foreground">{asset.name}</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {isOpening ? 'Opening…' : 'Open in new tab'}
        </p>
      </div>
      {isOpening
        ? <Loader2 className="mt-1 h-4 w-4 animate-spin text-muted-foreground" />
        : <ExternalLink className="mt-1 h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />}
    </button>
  );
}

export default function CoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [course, setCourse] = useState<Course | null>(null);
  const [maps, setMaps] = useState<CompositeMap[]>([]);
  const [assets, setAssets] = useState<CourseAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<CompositeMap | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [openingAssetId, setOpeningAssetId] = useState<string | null>(null);

  useEffect(() => {
    if (!courseId) {
      setError('Missing course id');
      setIsLoading(false);
      return;
    }
    const activeCourseId = courseId;
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const [courseData, compositeMaps, courseAssets] = await Promise.all([
          courseService.getCourse(activeCourseId),
          courseService.listCompositeMapsForCourse(activeCourseId),
          courseService.listCourseAssets(activeCourseId),
        ]);
        if (!courseData) throw new Error('Course not found');
        if (!cancelled) {
          setCourse(courseData as Course);
          setMaps(compositeMaps as CompositeMap[]);
          setAssets(courseAssets);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [courseId]);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await courseService.deleteCompositeMap(pendingDelete.id);
      setMaps((prev) => prev.filter((m) => m.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (err: any) {
      log.error('deleteCompositeMap failed:', err);
      setDeleteError(err?.message || 'Failed to delete map');
    } finally {
      setIsDeleting(false);
    }
  }, [pendingDelete]);

  const handleOpenAsset = useCallback(async (asset: CourseAsset) => {
    setOpeningAssetId(asset.id);
    try {
      const url = await courseService.getPresignedAssetUrl(asset.url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      log.error('Failed to open asset:', err);
    } finally {
      setOpeningAssetId(null);
    }
  }, []);

  if (isLoading) return <CoursePageLoading />;
  if (error || !course) return <CoursePageError message={error || 'Course not found'} />;

  return (
    <PageContainer>
      <BackToDashboardLink />
      <CoursePageHeader course={course} />
      <CompositeMapSection courseId={course.id} maps={maps} onRequestDelete={setPendingDelete} />
      <AssetsSection assets={assets} onOpen={handleOpenAsset} openingAssetId={openingAssetId} />

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => { if (!open) { setPendingDelete(null); setDeleteError(null); } }}
        title={`Delete "${pendingDelete?.name ?? ''}"?`}
        description="This permanently removes the concept map, every child map, all generated articles, and their citations. This cannot be undone."
        confirmLabel="Delete map"
        destructive
        isConfirming={isDeleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
      />
    </PageContainer>
  );
}
