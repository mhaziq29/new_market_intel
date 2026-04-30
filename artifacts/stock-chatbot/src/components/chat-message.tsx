import { memo, Fragment, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { format } from "date-fns";
import { User, Sparkles, Copy, RotateCw, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageState } from "@/hooks/use-chat-stream";
import { StockChart } from "@/components/stock-chart";

const CHART_MARKER = /\[CHART:([A-Z]{1,5})\]/g;

interface Segment {
  type: "text" | "chart";
  value: string;
}

function splitChartMarkers(content: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  CHART_MARKER.lastIndex = 0;
  while ((match = CHART_MARKER.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", value: content.slice(lastIndex, match.index) });
    }
    segments.push({ type: "chart", value: match[1] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < content.length) {
    segments.push({ type: "text", value: content.slice(lastIndex) });
  }
  if (segments.length === 0) {
    segments.push({ type: "text", value: content });
  }
  return segments;
}

interface ChatMessageProps {
  message: MessageState;
  onRegenerate?: () => void;
  canRegenerate?: boolean;
}

export const ChatMessage = memo(({ message, onRegenerate, canRegenerate }: ChatMessageProps) => {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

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
              <BotContent
                content={message.content}
                isStreaming={!!message.isStreaming}
              />
            )}
          </div>

          {/* Action row for assistant messages */}
          {!isUser && !message.isStreaming && message.content && (
            <div className="flex items-center gap-1 mt-2 px-1 opacity-60 hover:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60 rounded-md transition-colors"
                title="Copy reply"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-success" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Copy
                  </>
                )}
              </button>
              {canRegenerate && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  className="flex items-center gap-1.5 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-secondary/60 rounded-md transition-colors"
                  title="Regenerate response"
                >
                  <RotateCw className="w-3 h-3" /> Regenerate
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
ChatMessage.displayName = "ChatMessage";

interface BotContentProps {
  content: string;
  isStreaming: boolean;
}

function BotContent({ content, isStreaming }: BotContentProps) {
  const segments = useMemo(() => splitChartMarkers(content || ""), [content]);

  return (
    <div className="prose prose-invert max-w-none text-[15px]">
      {segments.map((seg, i) =>
        seg.type === "chart" ? (
          <StockChart key={`chart-${i}-${seg.value}`} symbol={seg.value} />
        ) : (
          <Fragment key={`text-${i}`}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                strong: ({ node, children, ...props }) => {
                  const text = String(children);
                  if (text.startsWith("$") || /^[A-Z]{2,5}$/.test(text)) {
                    return (
                      <span className="font-mono font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20">
                        {children}
                      </span>
                    );
                  }
                  if (
                    text.toLowerCase().includes("buy") ||
                    text.toLowerCase().includes("bullish") ||
                    text.toLowerCase().includes("target")
                  ) {
                    return (
                      <strong className="text-success" {...props}>
                        {children}
                      </strong>
                    );
                  }
                  if (
                    text.toLowerCase().includes("sell") ||
                    text.toLowerCase().includes("bearish") ||
                    text.toLowerCase().includes("risk")
                  ) {
                    return (
                      <strong className="text-destructive" {...props}>
                        {children}
                      </strong>
                    );
                  }
                  return <strong {...props}>{children}</strong>;
                },
              }}
            >
              {seg.value || (isStreaming && i === segments.length - 1 ? "" : "")}
            </ReactMarkdown>
          </Fragment>
        )
      )}
      {isStreaming && <span className="cursor-blink" />}
    </div>
  );
}

// Suppress unused import warning for icons that may be used by other parts later
void Sparkles;
