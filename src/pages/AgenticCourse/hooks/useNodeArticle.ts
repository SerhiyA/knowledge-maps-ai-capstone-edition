import { useEffect, useState } from 'react';
import { courseService } from '@/services/course';
import type { LoadedArticle } from '@/services/course';
import { Logger } from '@/utils/client-logger';

const log = new Logger('useNodeArticle');

interface UseNodeArticleResult {
  article: LoadedArticle | null;
  isLoading: boolean;
}

export function useNodeArticle(
  compositeMapId: string | null,
  conceptKey: string | null,
  articleStatus?: string,
  isOpen: boolean = true,
): UseNodeArticleResult {
  const [article, setArticle] = useState<LoadedArticle | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !compositeMapId || !conceptKey) {
      setArticle(null);
      return;
    }
    if (articleStatus !== 'READY') {
      setArticle(null);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    courseService
      .getArticleForConcept(compositeMapId, conceptKey)
      .then((result) => {
        if (cancelled) return;
        setArticle(result);
      })
      .catch((err) => {
        if (cancelled) return;
        log.error('fetch failed', err);
        setArticle(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, compositeMapId, conceptKey, articleStatus]);

  return { article, isLoading };
}
