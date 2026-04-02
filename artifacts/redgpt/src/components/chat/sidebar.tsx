import { useListOpenaiConversations, useDeleteOpenaiConversation, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { PlusIcon, Trash2, MessageSquare, Loader2, X } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";

interface SidebarProps {
  activeConversationId: number | null;
  onSelectConversation: (id: number | null) => void;
  onClose?: () => void;
}

export default function Sidebar({ activeConversationId, onSelectConversation, onClose }: SidebarProps) {
  const queryClient = useQueryClient();
  const { data: conversations, isLoading } = useListOpenaiConversations();
  const deleteMutation = useDeleteOpenaiConversation();

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    deleteMutation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
        if (activeConversationId === id) {
          onSelectConversation(null);
        }
      }
    });
  };

  return (
    <aside className="w-full h-full flex flex-col bg-sidebar border-r border-sidebar-border">
      {/* Header */}
      <div className="p-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
          <div className="w-3 h-3 rounded-full bg-primary shadow-[0_0_10px_rgba(220,38,38,0.6)]" />
          <span>RedGPT</span>
        </div>
        {/* Close button — only visible on mobile */}
        <button
          onClick={onClose}
          className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
          aria-label="Close sidebar"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* New Chat button */}
      <div className="px-3 pb-3 shrink-0">
        <Button
          onClick={() => onSelectConversation(null)}
          className="w-full justify-start gap-2 h-10 bg-sidebar-accent hover:bg-sidebar-accent/80 text-sidebar-foreground border border-sidebar-border/50 shadow-sm transition-all"
          variant="secondary"
        >
          <PlusIcon className="w-4 h-4 text-primary" />
          <span className="font-medium">New Chat</span>
        </Button>
      </div>

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {isLoading ? (
          <div className="flex justify-center p-4">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : conversations?.length === 0 ? (
          <div className="text-center p-4 text-sm text-muted-foreground mt-4">
            No conversations yet
          </div>
        ) : (
          conversations?.map((conv) => (
            <div
              key={conv.id}
              onClick={() => onSelectConversation(conv.id)}
              className={cn(
                "group relative flex flex-col gap-1 p-3 rounded-lg cursor-pointer transition-all duration-200",
                activeConversationId === conv.id
                  ? "bg-primary/10 text-primary-foreground border border-primary/20 shadow-sm"
                  : "hover:bg-sidebar-accent text-sidebar-foreground border border-transparent"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className={cn("w-4 h-4 shrink-0", activeConversationId === conv.id ? "text-primary" : "text-muted-foreground")} />
                  <span className="truncate text-sm font-medium">
                    {conv.title || "New Conversation"}
                  </span>
                </div>
                <button
                  onClick={(e) => handleDelete(e, conv.id)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:bg-destructive/20 hover:text-destructive rounded text-muted-foreground transition-all shrink-0"
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[10px] text-muted-foreground pl-6">
                {formatDistanceToNow(new Date(conv.createdAt), { addSuffix: true })}
              </span>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
