import { useEffect, useState } from 'react';
import { generateClient } from 'aws-amplify/data';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, GitBranch, Loader2, Map } from 'lucide-react';
import type { Schema } from '../../amplify/data/resource';
import { Button } from '@/components/ui/button';
import { fetchAllPaginatedData } from '../utils/fetchAllPaginatedData';

const client = generateClient<Schema>();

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

    async function loadCourse() {
      setIsLoading(true);
      setError(null);

      try {
        const { data: courseData } = await client.models.Course.get({ id: activeCourseId });
        if (!courseData) throw new Error('Course not found');

        const compositeMaps = await fetchAllPaginatedData(client, 'CompositeMap', {
          filter: { courseId: { eq: activeCourseId } },
        });

        if (!cancelled) {
          setCourse(courseData as Course);
          setMaps(compositeMaps as CompositeMap[]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load course');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadCourse();
    return () => { cancelled = true; };
  }, [courseId]);

  if (isLoading) {
    return (
      <div className="flex h-[calc(100vh-75px)] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error || !course) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <Button asChild variant="ghost" className="mb-4 gap-2 rounded-md">
          <Link to="/dashboard"><ArrowLeft className="h-4 w-4" />Dashboard</Link>
        </Button>
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error || 'Course not found'}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8">
      <Button asChild variant="ghost" className="mb-6 gap-2 rounded-md">
        <Link to="/dashboard"><ArrowLeft className="h-4 w-4" />Dashboard</Link>
      </Button>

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

      <section>
        <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Concept maps</h2>
        {maps.length === 0 ? (
          <div className="rounded-md border border-dashed border-border px-6 py-10 text-center">
            <GitBranch className="mx-auto h-9 w-9 text-muted-foreground/50" />
            <h3 className="mt-3 font-medium">No map saved yet</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              If generation is still running, open the workspace to continue or save the generated map.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {maps.map((map) => (
              <Link
                key={map.id}
                to={`/agentic-course/course/${course.id}`}
                className="rounded-md border border-border bg-card p-5 transition-colors hover:bg-muted/40"
              >
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    <GitBranch className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold">{map.name}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">Root: {map.rootMapConceptKey || 'not set'}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
