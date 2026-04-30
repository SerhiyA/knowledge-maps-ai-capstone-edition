import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { TAgenticMessage } from '@/types/amplifyDataSchema';

interface MessageListProps {
  messages: TAgenticMessage[];
}

const MessageList = ({ messages }: MessageListProps) => {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={cn(
            'flex max-w-[85%] min-w-0 flex-col gap-1',
            msg.role === 'user' ? 'self-end items-end' : 'self-start items-start'
          )}
        >
          {msg.agentName && msg.role === 'assistant' && (
            <span className="text-xs text-muted-foreground px-1">
              {msg.agentName}
            </span>
          )}
          <div
            className={cn(
              'min-w-0 overflow-hidden break-words rounded-2xl px-4 py-2 text-sm whitespace-pre-wrap',
              msg.role === 'user'
                ? 'bg-primary text-primary-foreground'
                : msg.role === 'system'
                  ? 'bg-destructive/10 text-destructive'
                  : 'bg-muted text-foreground'
            )}
          >
            {msg.content}
          </div>
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
};

export default MessageList;
