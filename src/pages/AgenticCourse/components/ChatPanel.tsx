import { useState, useRef, useEffect } from 'react';
import { ArrowUp, Paperclip, Loader2, RotateCcw } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import MessageList from './MessageList';
import type { TAgenticMessage } from '@/types/amplifyDataSchema';

interface ChatPanelProps {
  messages: TAgenticMessage[];
  isLoading: boolean;
  isWaitingForInput: boolean;
  isCompleted: boolean;
  hasSession: boolean;
  onSendMessage: (message: string) => void;
  onReset: () => void;
  attachedFiles: File[];
  onAttachFile: (file: File) => void;
  onRemoveFile: (index: number) => void;
  hideAttachment?: boolean;
}

const ChatPanel = ({ messages, isLoading, isWaitingForInput, isCompleted, hasSession, onSendMessage, onReset, attachedFiles, onAttachFile, onRemoveFile, hideAttachment }: ChatPanelProps) => {
  const [input, setInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
  }, [input]);

  const handleSend = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const canSend = input.trim().length > 0 && !isLoading;
  const showInput = !isCompleted;

  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background">
      <div className="shrink-0 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h3 className="truncate text-sm font-medium text-foreground">
            AI Assistant
          </h3>
          <div className="flex shrink-0 items-center gap-2">
            {isLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            )}
            {hasSession && !isLoading && (
              <Button
                type="button"
                onClick={onReset}
                className="h-7 gap-1 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" />
                New
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-muted-foreground">
              Start a conversation to generate your map
            </p>
          </div>
        ) : (
          <MessageList messages={messages} />
        )}
      </div>

      {showInput && (
        <div className="shrink-0 p-4">
          <div className="min-w-0 rounded-2xl border border-border bg-muted/50 p-3">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isWaitingForInput
                  ? 'Type your answer...'
                  : hasSession
                    ? 'Send a follow-up message...'
                    : 'Describe your concept map...'
              }
              rows={1}
              disabled={isLoading}
            />
            {attachedFiles.length > 0 && (
              <div className="flex min-w-0 flex-wrap gap-1 pt-1">
                {attachedFiles.map((file, i) => (
                  <span key={i} className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">
                    {file.name}
                    <button type="button" onClick={() => onRemoveFile(i)} className="cursor-pointer hover:text-foreground">×</button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between pt-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                accept=".pdf,.txt,.doc,.docx"
                onChange={(e) => {
                  const files = e.target.files;
                  if (files) {
                    Array.from(files).forEach((file) => onAttachFile(file));
                  }
                  e.target.value = '';
                }}
              />
              {!hideAttachment && (
                <Button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 w-8 rounded-full text-muted-foreground hover:text-foreground"
                  disabled={isLoading}
                >
                  <Paperclip className="h-4 w-4" />
                </Button>
              )}
              <Button
                type="button"
                disabled={!canSend}
                onClick={handleSend}
                className="h-8 w-8 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ChatPanel;
