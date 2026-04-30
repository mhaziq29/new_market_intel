import { useState, useRef, useCallback } from "react";

export type MessageState = {
  id: string | number;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  isStreaming?: boolean;
  followups?: string[];
};

interface UseChatStreamOptions {
  onTitleUpdated?: (title: string) => void;
  onComplete?: () => void;
}

export function useChatStream(
  conversationId?: number,
  options: UseChatStreamOptions = {},
) {
  const [messages, setMessages] = useState<MessageState[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sendMessage = useCallback(
    async (content: string) => {
      if (!conversationId || !content.trim()) return;

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      const tempUserId = `temp-user-${Date.now()}`;
      const tempAssistantId = `temp-assistant-${Date.now()}`;
      const now = new Date().toISOString();

      setMessages((prev) => [
        ...prev,
        { id: tempUserId, role: "user", content, createdAt: now },
        { id: tempAssistantId, role: "assistant", content: "", createdAt: now, isStreaming: true },
      ]);
      setIsTyping(true);
      setError(null);

      try {
        const response = await fetch(`/api/openai/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
          signal: abortControllerRef.current.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error(`Request failed: ${response.statusText}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        outer: while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";

          for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed.startsWith("data: ")) continue;
            try {
              const data = JSON.parse(trimmed.slice(6));
              if (data.done) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === tempAssistantId ? { ...m, isStreaming: false } : m))
                );
                optionsRef.current.onComplete?.();
                break outer;
              } else if (data.titleUpdated) {
                optionsRef.current.onTitleUpdated?.(String(data.titleUpdated));
              } else if (Array.isArray(data.followups)) {
                const fu = data.followups
                  .filter((s: unknown) => typeof s === "string")
                  .slice(0, 3);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === tempAssistantId ? { ...m, followups: fu } : m,
                  ),
                );
              } else if (data.content) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === tempAssistantId ? { ...m, content: m.content + data.content } : m
                  )
                );
              }
            } catch {
              // ignore malformed chunks
            }
          }
        }
      } catch (err: any) {
        if (err.name !== "AbortError") {
          setError("Failed to get response. Please try again.");
          setMessages((prev) => prev.filter((m) => m.id !== tempAssistantId && m.id !== tempUserId));
        }
      } finally {
        setIsTyping(false);
      }
    },
    [conversationId]
  );

  const stopGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsTyping(false);
    setMessages((prev) => prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)));
  }, []);

  return { messages, setMessages, sendMessage, isTyping, error, stopGeneration };
}
