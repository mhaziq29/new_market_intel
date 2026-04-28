import { useState, useRef, useEffect } from "react";
import { Send, Square, Command, Sparkles, TrendingUp, BarChart3, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ChatInputProps {
  onSend: (message: string) => void;
  onStop?: () => void;
  isStreaming?: boolean;
}

const QUICK_ACTIONS = [
  { label: "Top picks today", icon: Sparkles, prompt: "What are your top stock picks for today based on current market trends?" },
  { label: "Market overview", icon: BarChart3, prompt: "Give me a brief overview of how the major indices are performing right now." },
  { label: "Analyze AAPL", icon: TrendingUp, prompt: "Analyze AAPL. Provide recent performance, key catalysts, and a recommendation." },
  { label: "Risk assessment", icon: AlertTriangle, prompt: "What are the biggest macro risks in the market this week?" },
];

export function ChatInput({ onSend, onStop, isStreaming }: ChatInputProps) {
  const [input, setInput] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  }, [input]);

  const handleSend = () => {
    if (input.trim() && !isStreaming) {
      onSend(input.trim());
      setInput("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
        textareaRef.current.focus();
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 pb-6 pt-2">
      {/* Quick Actions (only show when input is empty to save space) */}
      {!input && !isStreaming && (
        <div className="flex flex-wrap gap-2 mb-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
          {QUICK_ACTIONS.map((action, i) => (
            <button
              key={i}
              onClick={() => onSend(action.prompt)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-muted-foreground bg-secondary/50 hover:bg-secondary hover:text-foreground border border-border/50 rounded-lg transition-colors shadow-sm"
            >
              <action.icon className="w-3.5 h-3.5" />
              {action.label}
            </button>
          ))}
        </div>
      )}

      {/* Input Container */}
      <div className="relative glass-panel rounded-2xl overflow-hidden shadow-2xl shadow-black focus-within:ring-2 focus-within:ring-primary/50 transition-all">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about a stock, trend, or market analysis..."
          className="w-full max-h-[200px] min-h-[60px] bg-transparent border-0 px-5 py-4 text-foreground placeholder:text-muted-foreground/60 resize-none focus:outline-none focus:ring-0 sm:text-[15px]"
          disabled={isStreaming}
        />
        
        <div className="absolute right-3 bottom-3 flex items-center gap-2 bg-card/80 backdrop-blur rounded-xl p-1">
          {isStreaming ? (
            <Button 
              size="icon" 
              variant="destructive" 
              className="h-8 w-8 rounded-lg shadow-md"
              onClick={onStop}
            >
              <Square className="w-4 h-4 fill-current" />
            </Button>
          ) : (
            <Button
              size="icon"
              className={cn(
                "h-8 w-8 rounded-lg transition-all duration-300",
                input.trim() 
                  ? "bg-primary text-primary-foreground shadow-lg shadow-primary/30" 
                  : "bg-secondary text-muted-foreground hover:bg-secondary/80"
              )}
              onClick={handleSend}
              disabled={!input.trim()}
            >
              <Send className="w-4 h-4" />
            </Button>
          )}
        </div>
        
        {/* Subtle decorative glow line */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-primary/20 to-transparent" />
      </div>
      
      <div className="text-center mt-3 flex items-center justify-center text-xs text-muted-foreground/50 font-medium">
        <Command className="w-3 h-3 mr-1" /> Enter to send, Shift+Enter for new line. AI can make mistakes.
      </div>
    </div>
  );
}
