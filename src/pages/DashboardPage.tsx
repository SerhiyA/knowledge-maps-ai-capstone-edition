import { useEffect, useMemo, useState } from 'react';
import { generateClient } from 'aws-amplify/data';
import { Link } from 'react-router-dom';
import { BookOpen, Loader2, Plus, Sparkles } from 'lucide-react';
import type { Schema } from '../../amplify/data/resource';
import { Button } from '@/components/ui/button';
import { getCurrentUserId } from '../utils/getCurrentUser.utils';

const client = generateClient<Schema>();

type CourseItem = Schema['Course']['type'];

export default function DashboardPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadCourses() {
      setIsLoading(true);
      setError(null);

      try {
        const userId = await getCurrentUserId();
        const { data } = await client.models.Course.list({
          filter: { authors: { contains: userId } },
        } as any);

        if (!cancelled) {
          setCourses((data || []) as CourseItem[]);
        }
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load courses');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    loadCourses();
    return () => { cancelled = true; };
  }, []);

  const sortedCourses = useMemo(
    () => [...courses].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))),
    [courses],
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-8">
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

      {isLoading ? (
        <div className="flex h-64 items-center justify-center rounded-md border border-border">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : sortedCourses.length === 0 ? (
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
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {sortedCourses.map((course) => (
            <Link
              key={course.id}
              to={`/courses/${course.id}`}
              className="group rounded-md border border-border bg-card p-5 transition-colors hover:bg-muted/40"
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-background">
                  <BookOpen className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-card-foreground">{course.name}</h2>
                  <p className="mt-2 line-clamp-3 text-sm leading-6 text-muted-foreground">
                    {course.description || 'No description provided.'}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
