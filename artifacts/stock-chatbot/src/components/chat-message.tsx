import { memo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { format } from "date-fns";
import { User, Sparkles, TrendingUp, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageState } from "@/hooks/use-chat-stream";

interface ChatMessageProps {
  message: MessageState;
}

export const ChatMessage = memo(({ message }: ChatMessageProps) => {
  const isUser = message.role === "user";

  return (
    <div
      className={cn(
        "flex w-full mb-8 animate-in fade-in slide-in-from-bottom-4 duration-300",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      <div
        className={cn(
          "flex max-w-[85%] md:max-w-[75%]",
          isUser ? "flex-row-reverse" : "flex-row"
        )}
      >
        {/* Avatar */}
        <div
          className={cn(
            "flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border shadow-sm",
            isUser
              ? "ml-4 bg-secondary border-border"
              : "mr-4 bg-gradient-to-br from-card to-secondary border-primary/20 shadow-primary/10 relative overflow-hidden group"
          )}
        >
          {isUser ? (
            <User className="w-5 h-5 text-muted-foreground" />
          ) : (
            <>
              {/* Bot Avatar from requirements */}
              <div className="absolute inset-0 bg-primary/5 group-hover:bg-primary/10 transition-colors" />
              <img 
                src={`${import.meta.env.BASE_URL}images/bot-avatar.png`}
                alt="AI Assistant"
                className="w-full h-full object-cover p-1.5"
                onError={(e) => {
                  // Fallback to icon if image isn't generated yet
                  e.currentTarget.style.display = 'none';
                  e.currentTarget.parentElement?.classList.add('flex', 'items-center', 'justify-center');
                  const SparkleIcon = <Sparkles className="w-5 h-5 text-primary" />;
                  // this is a hacky fallback but prevents broken images visually
                }}
              />
            </>
          )}
        </div>

        {/* Bubble */}
        <div className="flex flex-col min-w-0">
          <div className="flex items-center mb-1.5 px-1">
            <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
              {isUser ? "You" : "Market Intel AI"}
            </span>
            <span className="mx-2 text-muted-foreground/30">•</span>
            <span className="text-xs text-muted-foreground/60 font-mono">
              {format(new Date(message.createdAt), "HH:mm")}
            </span>
          </div>

          <div
            className={cn(
              "px-5 py-4 rounded-2xl relative shadow-sm",
              isUser
                ? "bg-primary text-primary-foreground rounded-tr-sm shadow-primary/10"
                : "bg-card border border-border/50 text-foreground rounded-tl-sm shadow-black/20"
            )}
          >
            {isUser ? (
              <p className="text-[15px] leading-relaxed whitespace-pre-wrap">
                {message.content}
              </p>
            ) : (
              <div className="prose prose-invert max-w-none text-[15px]">
                <ReactMarkdown 
                  remarkPlugins={[remarkGfm]}
                  components={{
                    // Custom renderer for strong tags to detect stock tickers and apply coloring
                    strong: ({node, children, ...props}) => {
                      const content = String(children);
                      if (content.startsWith('$') || /^[A-Z]{2,5}$/.test(content)) {
                        // Looks like a ticker
                        return <span className="font-mono font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">{children}</span>;
                      }
                      if (content.toLowerCase().includes('buy') || content.toLowerCase().includes('bullish') || content.toLowerCase().includes('target')) {
                         return <strong className="text-success" {...props}>{children}</strong>;
                      }
                      if (content.toLowerCase().includes('sell') || content.toLowerCase().includes('bearish') || content.toLowerCase().includes('risk')) {
                         return <strong className="text-destructive" {...props}>{children}</strong>;
                      }
                      return <strong {...props}>{children}</strong>;
                    }
                  }}
                >
                  {message.content || (message.isStreaming ? "" : "...")}
                </ReactMarkdown>
                {message.isStreaming && <span className="cursor-blink" />}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
ChatMessage.displayName = "ChatMessage";
