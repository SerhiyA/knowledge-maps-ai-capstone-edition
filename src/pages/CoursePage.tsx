import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, Loader2, Map } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EntityCard } from '@/components/EntityCard';
import { PageContainer } from '@/components/PageContainer';
import { courseService } from '@/services/course';
import type { Schema } from '../../amplify/data/resource';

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

function CompositeMapSection({ courseId, maps }: { courseId: string; maps: CompositeMap[] }) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Concept maps</h2>
      {maps.length === 0
        ? <EmptyMapsState />
        : <CompositeMapGrid courseId={courseId} maps={maps} />}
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

function CompositeMapGrid({ courseId, maps }: { courseId: string; maps: CompositeMap[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {maps.map((map) => (
        <EntityCard
          key={map.id}
          to={`/agentic-course/course/${courseId}`}
          icon={<GitBranch className="h-5 w-5" />}
          title={map.name}
          subtitle={`Root: ${map.rootMapConceptKey || 'not set'}`}
        />
      ))}
    </div>
  );
}

type Course = Schema['Course']['type'];
type CompositeMap = Schema['CompositeMap']['type'];

export default function CoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [course, setCourse] = useState<Course | null>(null);
  const [maps, setMaps] = useState<CompositeMap[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        const courseData = await courseService.getCourse(activeCourseId);
        if (!courseData) throw new Error('Course not found');
        const compositeMaps = await courseService.listCompositeMapsForCourse(activeCourseId);
        if (!cancelled) {
          setCourse(courseData as Course);
          setMaps(compositeMaps as CompositeMap[]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [courseId]);

  if (isLoading) return <CoursePageLoading />;
  if (error || !course) return <CoursePageError message={error || 'Course not found'} />;

  return (
    <PageContainer>
      <BackToDashboardLink />
      <CoursePageHeader course={course} />
      <CompositeMapSection courseId={course.id} maps={maps} />
    </PageContainer>
  );
}
