import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { format, isToday, isYesterday } from "date-fns";
import { MessageSquare, Plus, Trash2, TrendingUp, Loader2, Pencil, X, Check } from "lucide-react";
import {
  useListOpenaiConversations,
  useDeleteOpenaiConversation,
  useCreateOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { ThemeSwitcher } from "@/components/theme-switcher";

interface ChatSidebarProps {
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function ChatSidebar({ isMobileOpen = false, onMobileClose }: ChatSidebarProps) {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const { data: conversations, isLoading } = useListOpenaiConversations();
  const { mutate: deleteConv, isPending: isDeleting } = useDeleteOpenaiConversation();
  const { mutate: createConv, isPending: isCreating } = useCreateOpenaiConversation();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [renaming, setRenaming] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingId !== null) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingId]);

  const handleNewChat = () => {
    createConv(
      { data: { title: "New Analysis" } },
      {
        onSuccess: (newConv) => {
          queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
          setLocation(`/c/${newConv.id}`);
          onMobileClose?.();
        },
      },
    );
  };

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (!window.confirm("Delete this conversation?")) return;
    deleteConv(
      { id },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
          if (location === `/c/${id}`) {
            setLocation("/");
          }
        },
      },
    );
  };

  const startRename = (e: React.MouseEvent, id: number, currentTitle: string) => {
    e.preventDefault();
    e.stopPropagation();
    setEditingId(id);
    setDraftTitle(currentTitle);
  };

  const cancelRename = () => {
    setEditingId(null);
    setDraftTitle("");
  };

  const commitRename = async (id: number) => {
    const newTitle = draftTitle.trim();
    if (!newTitle) {
      cancelRename();
      return;
    }
    setRenaming(true);
    try {
      const base = import.meta.env.BASE_URL || "/";
      const resp = await fetch(`${base}api/openai/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle }),
      });
      if (resp.ok) {
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      }
    } catch {
      // ignore
    } finally {
      setRenaming(false);
      cancelRename();
    }
  };

  const formatConvDate = (dateStr: string) => {
    const date = new Date(dateStr);
    if (isToday(date)) return format(date, "HH:mm");
    if (isYesterday(date)) return "Yesterday";
    return format(date, "MMM d");
  };

  return (
    <>
      {/* Mobile backdrop */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-30 md:hidden"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      <div
        className={cn(
          "bg-sidebar border-r border-sidebar-border flex flex-col flex-shrink-0 z-40 relative overflow-hidden",
          // Desktop: take part of the row
          "md:relative md:flex md:w-72 lg:w-80 md:h-full",
          // Mobile: slide-in drawer
          "fixed inset-y-0 left-0 w-72 h-full transition-transform duration-300 ease-out",
          isMobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
        )}
      >
        {/* Decorative top gradient */}
        <div className="absolute top-0 left-0 right-0 h-32 bg-gradient-to-b from-primary/5 to-transparent pointer-events-none" />

        <div className="p-4 relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sidebar-foreground tracking-tight">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-lg shadow-primary/20">
              <TrendingUp className="w-4 h-4 text-white" strokeWidth={3} />
            </div>
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-white to-white/70">
              MarketIntel
            </span>
          </div>
          {/* Mobile close button */}
          <button
            type="button"
            onClick={onMobileClose}
            className="md:hidden flex items-center justify-center w-8 h-8 rounded-md hover:bg-sidebar-accent/40 text-sidebar-foreground/70"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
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
              {[1, 2, 3].map((i) => (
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
              const isEditing = editingId === conv.id;
              return (
                <div key={conv.id} className="relative group">
                  {isEditing ? (
                    <div
                      className={cn(
                        "flex items-center gap-1 px-2 py-2 rounded-lg border",
                        isActive
                          ? "bg-sidebar-accent border-sidebar-border/50"
                          : "bg-sidebar-accent/40 border-sidebar-border/30",
                      )}
                    >
                      <MessageSquare className="w-4 h-4 shrink-0 text-primary" />
                      <input
                        ref={inputRef}
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") commitRename(conv.id);
                          else if (e.key === "Escape") cancelRename();
                        }}
                        disabled={renaming}
                        maxLength={100}
                        className="flex-1 min-w-0 bg-transparent border-0 text-sm text-sidebar-foreground focus:outline-none focus:ring-0 px-1"
                      />
                      <button
                        type="button"
                        onClick={() => commitRename(conv.id)}
                        disabled={renaming}
                        className="p-1 rounded hover:bg-success/20 text-success"
                        aria-label="Save"
                      >
                        {renaming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={cancelRename}
                        className="p-1 rounded hover:bg-destructive/20 text-muted-foreground"
                        aria-label="Cancel"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <Link
                      href={`/c/${conv.id}`}
                      onClick={() => onMobileClose?.()}
                      className={cn(
                        "flex items-center justify-between px-3 py-2.5 rounded-lg text-sm transition-all duration-200",
                        isActive
                          ? "bg-sidebar-accent text-sidebar-foreground font-medium shadow-sm border border-sidebar-border/50"
                          : "text-sidebar-foreground/70 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground border border-transparent",
                      )}
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <MessageSquare
                          className={cn(
                            "w-4 h-4 shrink-0",
                            isActive ? "text-primary" : "text-muted-foreground",
                          )}
                        />
                        <span className="truncate">{conv.title}</span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 ml-2">
                        <span
                          className={cn(
                            "text-[10px] tabular-nums transition-opacity duration-200",
                            isActive ? "text-primary/70" : "text-muted-foreground/50",
                            "group-hover:opacity-0",
                          )}
                        >
                          {formatConvDate(conv.createdAt)}
                        </span>
                        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={(e) => startRename(e, conv.id, conv.title)}
                            className="p-1 rounded-md text-muted-foreground hover:text-primary hover:bg-primary/10"
                            aria-label="Rename"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleDelete(e, conv.id)}
                            disabled={isDeleting}
                            className="p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            aria-label="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </Link>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="p-3 border-t border-sidebar-border/50 relative z-10">
          <ThemeSwitcher />
        </div>
      </div>
    </>
  );
}
