import type { LoadedArticle } from '@/services/course';

export interface SelectedNode {
  id: number;
  label: string;
  description: string;
}

export type ArticleState =
  | { status: 'loading' }
  | { status: 'generating' }
  | { status: 'ready'; article: LoadedArticle }
  | { status: 'empty' };
