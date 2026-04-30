import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useParams } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateOpenaiConversation,
  useGetOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { Menu, Sparkles } from "lucide-react";

import { ChatSidebar } from "@/components/chat-sidebar";
import { ChatInput } from "@/components/chat-input";
import { ChatMessage } from "@/components/chat-message";
import { EmptyState } from "@/components/empty-state";
import { useChatStream } from "@/hooks/use-chat-stream";
import { ThemeSwitcher } from "@/components/theme-switcher";

export function ChatPage() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef<number | null>(null);

  const conversationId = id ? parseInt(id, 10) : undefined;

  const { data: conversation, isLoading: isConvLoading } = useGetOpenaiConversation(
    conversationId ?? 0,
    { query: { enabled: !!conversationId } }
  );

  const { messages, setMessages, sendMessage, isTyping, error, stopGeneration } =
    useChatStream(conversationId, {
      onTitleUpdated: () => {
        queryClient.invalidateQueries({
          queryKey: getListOpenaiConversationsQueryKey(),
        });
      },
      onComplete: () => {
        queryClient.invalidateQueries({
          queryKey: getListOpenaiConversationsQueryKey(),
        });
      },
    });

  const { mutateAsync: createConv } = useCreateOpenaiConversation();
  const [isMobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Close the mobile sidebar whenever the route (conversation) changes.
  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [conversationId]);

  // Find the most recent user message (used to regenerate the latest reply)
  const lastAssistantIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return i;
    }
    return -1;
  })();
  const lastAssistantFollowups =
    lastAssistantIndex >= 0
      ? messages[lastAssistantIndex].followups ?? []
      : [];

  const handleRegenerate = useCallback(() => {
    if (isTyping) return;
    // Find the user message immediately preceding the latest assistant message
    let userMsg: string | null = null;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        userMsg = messages[i].content;
        break;
      }
    }
    if (userMsg) sendMessage(userMsg);
  }, [messages, isTyping, sendMessage]);

  // When conversation data first loads, populate messages from DB
  useEffect(() => {
    if (!conversationId || !conversation) return;
    // Only initialise once per conversation to avoid overwriting streaming state
    if (initializedRef.current === conversationId) return;
    initializedRef.current = conversationId;

    setMessages(
      conversation.messages.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt),
      }))
    );

    // Auto-send any queued message (from home screen flow)
    const pending = sessionStorage.getItem("pending_message");
    if (pending) {
      sessionStorage.removeItem("pending_message");
      sendMessage(pending);
    }
  }, [conversationId, conversation, setMessages, sendMessage]);

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  // Called from home screen: create conversation then send the message
  const handleInitialSend = async (content: string) => {
    if (!content.trim()) return;
    try {
      // Use a placeholder; the server will auto-generate a real title
      // after the first AI response and stream it back to us.
      const newConv = await createConv({ data: { title: "New Analysis" } });
      queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      sessionStorage.setItem("pending_message", content);
      setLocation(`/c/${newConv.id}`);
    } catch (e) {
      console.error("Failed to create conversation", e);
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      {/* Background overlay */}
      <div
        className="absolute inset-0 pointer-events-none opacity-30"
        style={{
          backgroundImage: `url(/images/dark-finance-bg.png)`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      />

      <ChatSidebar
        isMobileOpen={isMobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
      />

      <main className="flex-1 flex flex-col h-full relative z-10 min-w-0">
        {/* Top bar */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 md:px-8 py-3 border-b border-border/20 bg-background/60 backdrop-blur">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(true)}
            className="md:hidden flex items-center justify-center w-9 h-9 rounded-md hover:bg-secondary/60 text-foreground"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="md:hidden text-sm font-semibold tracking-tight">MarketIntel</div>
          <div className="flex-1" />
          <div className="w-44 sm:w-56">
            <ThemeSwitcher />
          </div>
        </div>

        {/* Chat messages */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-4 md:px-8 pt-8 pb-4"
        >
          <div className="max-w-3xl mx-auto flex flex-col min-h-full">
            {!conversationId ? (
              <EmptyState onActionSelect={handleInitialSend} />
            ) : isConvLoading ? (
              <div className="flex items-center justify-center mt-32 text-muted-foreground text-sm">
                Loading...
              </div>
            ) : (
              <div className="flex flex-col pb-8">
                {messages.length === 0 && !isTyping && (
                  <div className="text-center text-muted-foreground mt-32 text-sm opacity-60">
                    Start the conversation below.
                  </div>
                )}
                {messages.map((msg, idx) => {
                  const isLastAssistant =
                    msg.role === "assistant" && idx === lastAssistantIndex;
                  return (
                    <ChatMessage
                      key={String(msg.id) + idx}
                      message={msg}
                      onRegenerate={isLastAssistant ? handleRegenerate : undefined}
                      canRegenerate={isLastAssistant && !isTyping}
                    />
                  );
                })}
                {/* Follow-up suggestions appear after the most recent completed assistant reply */}
                {!isTyping && lastAssistantFollowups.length > 0 && (
                  <div className="ml-14 -mt-4 mb-6 flex flex-wrap gap-2 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/60 mr-1">
                      <Sparkles className="w-3 h-3" /> Follow up
                    </span>
                    {lastAssistantFollowups.map((q, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="text-xs font-medium text-foreground bg-secondary/40 hover:bg-primary/15 hover:text-primary border border-border/40 hover:border-primary/30 rounded-full px-3 py-1.5 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
                {error && (
                  <div className="text-destructive text-sm text-center py-2">{error}</div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Input */}
        <div className="shrink-0 border-t border-border/20 bg-background/80 backdrop-blur">
          <ChatInput
            onSend={conversationId ? sendMessage : handleInitialSend}
            onStop={stopGeneration}
            isStreaming={isTyping}
          />
        </div>
      </main>
    </div>
  );
}
