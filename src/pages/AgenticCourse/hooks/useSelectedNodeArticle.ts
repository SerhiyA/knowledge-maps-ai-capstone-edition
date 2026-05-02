import type { LoadedMapNode, LoadedArticle } from '@/services/course';
import { useNodeArticle } from './useNodeArticle';
import type { useLoadCourse } from './useLoadCourse';
import type { SelectedNode } from './useNodeSidebarSelection';

type LoadedCourseHook = ReturnType<typeof useLoadCourse>;

interface UseSelectedNodeArticleArgs {
  loadedCourse: LoadedCourseHook;
  selectedNode: SelectedNode | null;
  sidebarOpen: boolean;
}

interface UseSelectedNodeArticleResult {
  selectedDbNode: LoadedMapNode | undefined;
  article: LoadedArticle | null;
  isLoading: boolean;
  isGenerating: boolean;
}

export function useSelectedNodeArticle({
  loadedCourse,
  selectedNode,
  sidebarOpen,
}: UseSelectedNodeArticleArgs): UseSelectedNodeArticleResult {
  const selectedDbNode = loadedCourse.course?.nodes.find((n) => n.label === selectedNode?.label);
  const { article, isLoading } = useNodeArticle(
    loadedCourse.course?.compositeMapId ?? null,
    selectedDbNode?.conceptKey ?? null,
    selectedDbNode?.articleStatus,
    sidebarOpen,
  );
  const isGenerating = selectedDbNode?.articleStatus === 'GENERATING';
  return { selectedDbNode, article, isLoading, isGenerating };
}
