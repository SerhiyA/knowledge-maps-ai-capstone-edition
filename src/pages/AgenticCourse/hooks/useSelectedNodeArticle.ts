import type { LoadedMapNode } from '@/services/course';
import type { ArticleState, SelectedNode } from '../types';
import { useNodeArticle } from './useNodeArticle';
import type { useLoadCourse } from './useLoadCourse';

type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

interface UseSelectedNodeArticleArgs {
  loadedCourse: LoadedCourseHook;
  selectedNode: SelectedNode | null;
  sidebarOpen: boolean;
}

interface UseSelectedNodeArticleResult {
  selectedDbNode: LoadedMapNode | undefined;
  articleState: ArticleState;
}

export function useSelectedNodeArticle({
  loadedCourse,
  selectedNode,
  sidebarOpen,
}: UseSelectedNodeArticleArgs): UseSelectedNodeArticleResult {
  const course = loadedCourse.state.status === 'loaded' ? loadedCourse.state.course : null;
  const selectedDbNode = course?.nodes.find((n) => n.label === selectedNode?.label);

  const { article, isLoading } = useNodeArticle(
    course?.compositeMapId ?? null,
    selectedDbNode?.conceptKey ?? null,
    selectedDbNode?.articleStatus,
    sidebarOpen,
  );

  const articleState: ArticleState = (() => {
    if (isLoading) return { status: 'loading' };
    if (selectedDbNode?.articleStatus === 'GENERATING') return { status: 'generating' };
    if (article && article.content.trim()) return { status: 'ready', article };
    return { status: 'empty' };
  })();

  return { selectedDbNode, articleState };
}
