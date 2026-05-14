import { BookOpen, GitBranch, ArrowRight, Loader2 } from 'lucide-react';
import { Sheet, SheetContent } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import type { SourceCitation } from '@/services/course';
import type { ArticleState, SelectedNode } from '../types';

function NodeSidebarHeader({ node }: { node: SelectedNode }) {
  return (
    <div className="border-b border-border px-6 py-5 pr-12">
      <h2 className="text-xl font-semibold text-foreground">{node.label}</h2>
      {node.description && (
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{node.description}</p>
      )}
    </div>
  );
}

function NodeSidebarBody({ state }: { state: ArticleState }) {
  return (
    <div className="flex-1 overflow-y-auto px-6 py-5">
      {state.status === 'loading' && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      )}
      {state.status === 'generating' && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary/40 mb-4" />
          <p className="text-sm text-muted-foreground">Generating article...</p>
        </div>
      )}
      {state.status === 'ready' && (
        <div
          className="prose prose-sm max-w-none text-foreground"
          dangerouslySetInnerHTML={{ __html: state.article.content }}
        />
      )}
      {state.status === 'empty' && (
        <div className="flex flex-col items-center justify-center py-12 text-center">
          <BookOpen className="h-12 w-12 text-muted-foreground/40 mb-4" />
          <p className="text-sm text-muted-foreground">No article has been generated for this concept yet.</p>
        </div>
      )}
    </div>
  );
}

function NodeSidebarCitations({
  citations,
  onCitationClick,
}: {
  citations: SourceCitation[];
  onCitationClick?: (citation: SourceCitation) => void;
}) {
  return (
    <div className="border-t border-border px-6 py-4">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Sources</h3>
      <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
        {citations.map((citation, i) => (
          <div
            key={i}
            id={`cite-${i + 1}`}
            className={`rounded-md border border-border bg-muted/30 px-3 py-2${
              onCitationClick ? ' lg:cursor-pointer lg:hover:bg-muted/60 lg:transition-colors' : ''
            }`}
            onClick={onCitationClick ? () => onCitationClick(citation) : undefined}
          >
            <p className="text-xs font-medium text-foreground">
              <span className="mr-1.5 font-semibold text-muted-foreground tabular-nums">
                [{i + 1}]
              </span>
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
  );
}

interface NodeSidebarActionsProps {
  node: SelectedNode;
  hasArticle: boolean;
  isGenerating: boolean;
  isRootNode: boolean;
  hasChildMap: boolean;
  onGenerateArticle: (node: SelectedNode) => void;
  onGenerateChildMap: (node: SelectedNode) => void;
  onExploreChildMap: (node: SelectedNode) => void;
}

function NodeSidebarActions({
  node,
  hasArticle,
  isGenerating,
  isRootNode,
  hasChildMap,
  onGenerateArticle,
  onGenerateChildMap,
  onExploreChildMap,
}: NodeSidebarActionsProps) {
  const showGenerateArticle = !hasArticle && !isGenerating;
  const showChildMapAction = !isRootNode;

  return (
    <div className="border-t border-border px-6 py-4 space-y-3">
      {showGenerateArticle && (
        <Button
          onClick={() => onGenerateArticle(node)}
          className="w-full justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <BookOpen className="h-4 w-4" />
          Generate Article
        </Button>
      )}

      {showChildMapAction && (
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
  );
}

interface NodeSidebarProps {
  node: SelectedNode | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  articleState: ArticleState;
  hasChildMap?: boolean;
  isRootNode?: boolean;
  onGenerateArticle: (node: SelectedNode) => void;
  onGenerateChildMap: (node: SelectedNode) => void;
  onExploreChildMap: (node: SelectedNode) => void;
  onCitationClick?: (citation: SourceCitation) => void;
}

const NodeSidebar = ({
  node,
  open,
  onOpenChange,
  articleState,
  hasChildMap,
  isRootNode,
  onGenerateArticle,
  onGenerateChildMap,
  onExploreChildMap,
  onCitationClick,
}: NodeSidebarProps) => {
  if (!node) return null;

  const citations = articleState.status === 'ready' ? articleState.article.citations : [];

  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={false}>
      <SheetContent side="left" modal={false}>
        <div className="flex h-full flex-col">
          <NodeSidebarHeader node={node} />
          <NodeSidebarBody state={articleState} />
          {citations.length > 0 && (
            <NodeSidebarCitations citations={citations} onCitationClick={onCitationClick} />
          )}
          <NodeSidebarActions
            node={node}
            hasArticle={articleState.status === 'ready'}
            isGenerating={articleState.status === 'generating'}
            isRootNode={!!isRootNode}
            hasChildMap={!!hasChildMap}
            onGenerateArticle={onGenerateArticle}
            onGenerateChildMap={onGenerateChildMap}
            onExploreChildMap={onExploreChildMap}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default NodeSidebar;
