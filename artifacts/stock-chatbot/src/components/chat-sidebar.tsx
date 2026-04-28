import { Link, useLocation } from "wouter";
import { format, isToday, isYesterday } from "date-fns";
import { MessageSquare, Plus, Trash2, TrendingUp, Loader2 } from "lucide-react";
import { useListOpenaiConversations, useDeleteOpenaiConversation, useCreateOpenaiConversation } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { ThemeSwitcher } from "@/components/theme-switcher";

export function ChatSidebar() {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const { data: conversations, isLoading } = useListOpenaiConversations();
  const { mutate: deleteConv, isPending: isDeleting } = useDeleteOpenaiConversation();
  const { mutate: createConv, isPending: isCreating } = useCreateOpenaiConversation();

  const handleNewChat = () => {
    createConv(
      { data: { title: "New Analysis" } },
      {
        onSuccess: (newConv) => {
          queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
          setLocation(`/c/${newConv.id}`);
        }
      }
    );
  };

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    e.stopPropagation();
    deleteConv(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
          if (location === `/c/${id}`) {
            setLocation("/");
          }
        }
      }
    );
  };

  const formatConvDate = (dateStr: string) => {
    const date = new Date(dateStr);
    if (isToday(date)) return format(date, "HH:mm");
    if (isYesterday(date)) return "Yesterday";
    return format(date, "MMM d");
  };

  return (
    <div className="w-64 md:w-72 lg:w-80 h-full bg-sidebar border-r border-sidebar-border flex flex-col flex-shrink-0 z-10 hidden md:flex relative overflow-hidden">
      {/* Decorative top gradient */}
      <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-primary/5 to-transparent pointer-events-none" />

      <div className="p-4 relative z-10 flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold text-sidebar-foreground tracking-tight">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-lg shadow-primary/20">
            <TrendingUp className="w-4 h-4 text-white" strokeWidth={3} />
          </div>
          <span className="bg-clip-text text-transparent bg-gradient-to-r from-white to-white/70">MarketIntel</span>
        </div>
      </div>

      <div className="px-4 pb-4">
        <Button 
          onClick={handleNewChat} 
          disabled={isCreating}
          className="w-full justify-start gap-2 bg-sidebar-accent/50 text-sidebar-foreground hover:bg-primary/20 hover:text-primary border border-sidebar-border/50 shadow-sm"
          variant="outline"
        >
          {isCreating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
          New Analysis
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 space-y-1">
        <div className="px-2 py-1.5 text-xs font-semibold text-sidebar-foreground/40 uppercase tracking-wider mb-1">
          Recent
        </div>

        {isLoading ? (
          <div className="flex flex-col gap-2 p-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-12 bg-sidebar-accent/30 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : conversations?.length === 0 ? (
          <div className="px-2 py-6 text-center text-sm text-muted-foreground flex flex-col items-center">
            <MessageSquare className="w-8 h-8 mb-2 opacity-20" />
            <p>No history yet</p>
          </div>
 ) : (
 (Array.isArray(conversations) ? conversations : []).map((conv) => {
            const isActive = location === `/c/${conv.id}`;
            return (
              <Link 
                key={conv.id} 
                href={`/c/${conv.id}`}
                className={cn(
                  "group flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-all duration-200",
                  isActive 
                    ? "bg-sidebar-accent text-sidebar-foreground font-medium shadow-sm border border-sidebar-border/50" 
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground border border-transparent"
                )}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <MessageSquare className={cn("w-4 h-4 shrink-0", isActive ? "text-primary" : "text-muted-foreground")} />
                  <span className="truncate">{conv.title}</span>
                </div>
                
                <div className="flex items-center gap-1 shrink-0 ml-2">
                  <span className={cn(
                    "text-[10px] tabular-nums transition-opacity duration-200",
                    isActive ? "text-primary/70" : "text-muted-foreground/50",
                    "group-hover:opacity-0"
                  )}>
                    {formatConvDate(conv.createdAt)}
                  </span>
                  <button
                    onClick={(e) => handleDelete(e, conv.id)}
                    disabled={isDeleting}
                    className="opacity-0 group-hover:opacity-100 absolute right-4 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Link>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-sidebar-border/50 relative z-10">
        <ThemeSwitcher />
      </div>
    </div>
  );
}
