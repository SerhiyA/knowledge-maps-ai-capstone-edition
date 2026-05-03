import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Loader2, Plus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EntityCard } from '@/components/EntityCard';
import { PageContainer } from '@/components/PageContainer';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DeleteIconButton } from '@/components/DeleteIconButton';
import { courseService } from '@/services/course';
import { authService } from '@/services/auth';
import { Logger } from '@/utils/client-logger';
import type { Schema } from '../../amplify/data/resource';

const log = new Logger('DashboardPage');

type CourseItem = Schema['Course']['type'];


function DashboardHeader() {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Courses</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Create source-grounded concept maps, generate articles, and explore child maps.
        </p>
      </div>
      <Button asChild className="gap-2 rounded-md">
        <Link to="/create-agentic-course">
          <Plus className="h-4 w-4" />
          New agentic course
        </Link>
      </Button>
    </div>
  );
}

function CoursesLoadingState() {
  return (
    <div className="flex h-64 items-center justify-center rounded-md border border-border">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function CoursesErrorState({ message }: { message: string }) {
  return (
    <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      {message}
    </div>
  );
}

function EmptyCoursesState() {
  return (
    <div className="flex min-h-80 flex-col items-center justify-center rounded-md border border-dashed border-border px-6 text-center">
      <Sparkles className="h-10 w-10 text-muted-foreground/50" />
      <h2 className="mt-4 text-lg font-semibold">No courses yet</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        Start with a topic and optional source files. The agentic pipeline will create the first concept map.
      </p>
      <Button asChild className="mt-5 gap-2 rounded-md">
        <Link to="/create-agentic-course">
          <Plus className="h-4 w-4" />
          Create course
        </Link>
      </Button>
    </div>
  );
}

interface CoursesGridProps {
  courses: CourseItem[];
  onRequestDelete: (course: CourseItem) => void;
}

function CoursesGrid({ courses, onRequestDelete }: CoursesGridProps) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {courses.map((course) => (
        <EntityCard
          key={course.id}
          to={`/courses/${course.id}`}
          icon={<BookOpen className="h-5 w-5" />}
          title={course.name}
          subtitle={course.description || 'No description provided.'}
          action={
            <DeleteIconButton
              ariaLabel={`Delete ${course.name}`}
              onClick={() => onRequestDelete(course)}
            />
          }
        />
      ))}
    </div>
  );
}



export default function DashboardPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<CourseItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setError(null);
      try {
        const userId = await authService.getCurrentUserId();
        const list = await courseService.listCoursesForAuthor(userId);
        if (!cancelled) setCourses(list as CourseItem[]);
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load courses');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const sortedCourses = useMemo(
    () => [...courses].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))),
    [courses],
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await courseService.deleteCourse(pendingDelete.id);
      setCourses((prev) => prev.filter((c) => c.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch (err: any) {
      log.error('deleteCourse failed:', err);
      setDeleteError(err?.message || 'Failed to delete course');
    } finally {
      setIsDeleting(false);
    }
  }, [pendingDelete]);

  return (
    <PageContainer>
      <DashboardHeader />
      {isLoading ? <CoursesLoadingState />
        : error ? <CoursesErrorState message={error} />
        : sortedCourses.length === 0 ? <EmptyCoursesState />
        : <CoursesGrid courses={sortedCourses} onRequestDelete={setPendingDelete} />}

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => { if (!open) { setPendingDelete(null); setDeleteError(null); } }}
        title={`Delete "${pendingDelete?.name ?? ''}"?`}
        description="This permanently removes the course, its concept maps, articles, uploaded files, and chat history. This cannot be undone."
        confirmLabel="Delete course"
        destructive
        isConfirming={isDeleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
      />
    </PageContainer>
  );
}
