import { useState, useEffect } from 'react';
import { BookOpen, GitBranch, ArrowRight, Loader2 } from 'lucide-react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../../../../amplify/data/resource';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { fetchAllPaginatedData } from '@/utils/fetchAllPaginatedData';

const client = generateClient<Schema>();

interface NodeData {
  id: number;
  label: string;
  description: string;
}

interface SourceCitation {
  fileName: string;
  pageNumber?: number;
  quote: string;
}

interface NodeSidebarProps {
  node: NodeData | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  articleContent?: string | null;
  hasChildMap?: boolean;
  onGenerateArticle: (node: NodeData) => void;
  onGenerateChildMap: (node: NodeData) => void;
  onExploreChildMap: (node: NodeData) => void;
  isRootNode?: boolean;
  compositeMapId?: string | null;
  nodeConceptKey?: string | null;
  articleStatus?: string;
  onCitationClick?: (citation: SourceCitation) => void;
}

const NodeSidebar = ({
  node,
  open,
  onOpenChange,
  articleContent,
  hasChildMap,
  onGenerateArticle,
  onGenerateChildMap,
  onExploreChildMap,
  isRootNode,
  compositeMapId,
  nodeConceptKey,
  articleStatus,
  onCitationClick,
}: NodeSidebarProps) => {
  const [fetchedArticle, setFetchedArticle] = useState<string | null>(null);
  const [isArticleLoading, setIsArticleLoading] = useState(false);
  const [fetchedCitations, setFetchedCitations] = useState<SourceCitation[]>([]);

  // Fetch article (and citations) when sidebar opens for a node with READY status
  useEffect(() => {
    if (!open || !compositeMapId || !nodeConceptKey) {
      setFetchedArticle(null);
      setFetchedCitations([]);
      return;
    }
    if (articleStatus !== 'READY') {
      setFetchedArticle(null);
      setFetchedCitations([]);
      return;
    }

    let cancelled = false;
    setIsArticleLoading(true);

    (async () => {
      try {
        // Use fetchAllPaginatedData to handle DynamoDB scan pagination —
        // Article.list with filter may return partial results on the first page.
        const articles = await fetchAllPaginatedData(client, 'Article', {
          filter: {
            and: [
              { compositeMapId: { eq: compositeMapId } },
              { conceptKey: { eq: nodeConceptKey } },
            ],
          },
        });
        const article = (articles as any[])[0];
        if (cancelled) return;

        console.log('[NodeSidebar] article fetched from server:', {
          conceptKey: nodeConceptKey,
          compositeMapId,
          articleId: article?.id,
          status: article?.status,
          contentLength: article?.content?.length ?? 0,
          hasSourceCitationsJson: !!article?.sourceCitationsJson,
          sourceCitationsJson: article?.sourceCitationsJson,
        });

        if (article?.content) {
          setFetchedArticle(article.content);
        }
        if (article?.sourceCitationsJson) {
          try {
            const parsed = JSON.parse(article.sourceCitationsJson);
            console.log('[NodeSidebar] parsed citations:', parsed);
            if (Array.isArray(parsed)) {
              setFetchedCitations(parsed);
            } else {
              setFetchedCitations([]);
            }
          } catch (err) {
            console.error('[NodeSidebar] failed to parse sourceCitationsJson', err);
            setFetchedCitations([]);
          }
        } else {
          setFetchedCitations([]);
        }
      } catch (err) {
        console.error('[NodeSidebar] Article fetch failed', err);
      } finally {
        if (!cancelled) setIsArticleLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [open, compositeMapId, nodeConceptKey, articleStatus]);

  // Strip <section class="citations"> from article HTML — citations are shown in the sidebar Sources section
  const rawArticle = articleContent || fetchedArticle;
  const displayArticle = rawArticle
    ? rawArticle.replace(/<section\s+class="citations"[\s\S]*?<\/section>/gi, '').trim()
    : null;
  const isGenerating = articleStatus === 'GENERATING';

  if (!node) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent side="left" modal={false}>
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className="border-b border-border px-6 py-5 pr-12">
            <h2 className="text-xl font-semibold text-foreground">
              {node.label}
            </h2>
            {node.description && (
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                {node.description}
              </p>
            )}
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {isArticleLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : isGenerating ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Loader2 className="h-12 w-12 animate-spin text-primary/40 mb-4" />
                <p className="text-sm text-muted-foreground">
                  Generating article...
                </p>
              </div>
            ) : displayArticle ? (
              <div
                className="prose prose-sm max-w-none text-foreground"
                dangerouslySetInnerHTML={{ __html: displayArticle }}
              />
            ) : (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <BookOpen className="h-12 w-12 text-muted-foreground/40 mb-4" />
                <p className="text-sm text-muted-foreground">
                  No article has been generated for this concept yet.
                </p>
              </div>
            )}
          </div>

          {/* Citations */}
          {fetchedCitations.length > 0 && (
            <div className="border-t border-border px-6 py-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
                Sources
              </h3>
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {fetchedCitations.map((citation, i) => (
                  <div
                    key={i}
                    className={`rounded-md border border-border bg-muted/30 px-3 py-2${
                      onCitationClick ? ' lg:cursor-pointer lg:hover:bg-muted/60 lg:transition-colors' : ''
                    }`}
                    onClick={onCitationClick ? () => onCitationClick(citation) : undefined}
                  >
                    <p className="text-xs font-medium text-foreground">
                      {citation.fileName}
                      {citation.pageNumber && (
                        <span className="text-muted-foreground"> p. {citation.pageNumber}</span>
                      )}
                    </p>
                    {citation.quote && (
                      <p className="mt-1 text-xs text-muted-foreground italic leading-relaxed line-clamp-3">
                        &ldquo;{citation.quote}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="border-t border-border px-6 py-4 space-y-3">
            {!displayArticle && !isGenerating && (
              <Button
                onClick={() => onGenerateArticle(node)}
                className="w-full justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                <BookOpen className="h-4 w-4" />
                Generate Article
              </Button>
            )}

            {!isRootNode && (
              hasChildMap ? (
                <Button
                  onClick={() => onExploreChildMap(node)}
                  className="w-full justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  <ArrowRight className="h-4 w-4" />
                  Explore Further
                </Button>
              ) : (
                <Button
                  onClick={() => onGenerateChildMap(node)}
                  className="w-full justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground hover:bg-muted"
                >
                  <GitBranch className="h-4 w-4" />
                  Generate Child Map
                </Button>
              )
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default NodeSidebar;
