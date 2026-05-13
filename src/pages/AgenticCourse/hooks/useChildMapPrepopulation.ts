import { useEffect, useRef } from 'react';
import type { useAgenticPipeline } from './useAgenticPipeline';
import type { useLoadCourse } from './useLoadCourse';

type Pipeline = ReturnType<typeof useAgenticPipeline>;
type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

export interface ChildMapRouteState {
  parentNode?: { label: string; description: string };
  parentTopic?: string;
}

interface UseChildMapPrepopulationArgs {
  courseId?: string;
  conceptKey?: string;
  routeState: ChildMapRouteState | null;
  pipeline: Pipeline;
  loadedCourse: LoadedCourseHook;
  // Set by useSessionReattach. The course-mode auto-start MUST wait for this to be true,
  // otherwise a reload of a child-map URL whose session is still re-attachable kicks off
  // a brand new generation while reattach is still mid-flight.
  reattachResolved: boolean;
}

export function useChildMapPrepopulation({
  courseId,
  conceptKey,
  routeState,
  pipeline,
  loadedCourse,
  reattachResolved,
}: UseChildMapPrepopulationArgs) {
  // Pre-populate chat for child map generation entered via in-app navigation with route state.
  const hasPrePopulated = useRef(false);
  useEffect(() => {
    if (hasPrePopulated.current) return;
    if (conceptKey && routeState?.parentNode && !pipeline.sessionId) {
      hasPrePopulated.current = true;
      const parentLabel = routeState.parentNode.label;
      const parentTopic = routeState.parentTopic || '';
      const prefilled = `Generate a detailed child map for "${parentLabel}"${parentTopic ? ` (from the course "${parentTopic}")` : ''}. This should explore the sub-concepts of "${parentLabel}" in depth.`;

      pipeline.addLocalMessage(
        'system',
        `You are generating a child map for the concept "${parentLabel}". The parent node description: "${routeState.parentNode.description}"`,
        'System',
      );
      pipeline.addLocalMessage('user', prefilled);
    }
  }, [conceptKey, routeState, pipeline.sessionId, pipeline.addLocalMessage]);

  // Pre-populate and auto-start chat for child map generation in course mode (no route state).
  const hasPrePopulatedCourse = useRef(false);
  useEffect(() => {
    if (hasPrePopulatedCourse.current) return;
    if (!courseId || !conceptKey || loadedCourse.state.status !== 'child-map-missing') return;
    // Reload guards:
    //   1. If reattach already produced a sessionId, this child map is already live — don't start a new one.
    //   2. If reattach is still resolving, wait. Starting now races a possibly-successful reattach,
    //      ending up with two parallel pipelines (the symptom: page generates the map twice on reload).
    if (pipeline.sessionId) return;
    if (!reattachResolved) return;
    hasPrePopulatedCourse.current = true;

    const childMapState = loadedCourse.state;
    const conceptLabel = conceptKey.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const courseName = childMapState.header.courseName;
    const parentNodes = childMapState.parentNodeLabels;

    pipeline.addLocalMessage(
      'system',
      `You are generating a child map for the concept "${conceptLabel}" in the course "${courseName}".`,
      'System',
    );

    const courseDescription = [
      `This is a CHILD MAP within the course "${courseName}".`,
      `The parent concept map covers: ${parentNodes.join(', ')}.`,
      `Focus specifically on "${conceptLabel}" in the context of the parent course.`,
      `Do not re-ask about target audience, scope, or depth — infer from the parent course context.`,
    ].join(' ');

    const userMessage = `Generate a detailed child map for "${conceptLabel}". This should explore the sub-concepts in depth.`;
    pipeline.startChildMap({
      courseId,
      topic: userMessage,
      courseDescription,
      parentConceptKey: conceptKey,
      compositeMapId: childMapState.compositeMapId,
    });
  }, [courseId, conceptKey, loadedCourse.state, pipeline.addLocalMessage, pipeline.startChildMap, pipeline.sessionId, reattachResolved]);
}
