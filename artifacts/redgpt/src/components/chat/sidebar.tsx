import { useState, useMemo, useRef, useEffect } from "react";
import {
  useListOpenaiConversations,
  useDeleteOpenaiConversation,
  useUpdateOpenaiConversation,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useUser, useClerk } from "@clerk/react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PlusIcon, Trash2, MessageSquare, Loader2, X, LogIn, LogOut,
  User, ImageIcon, Search, Sun, Moon, Pin, PinOff, Pencil, Check,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { useTheme } from "@/hooks/useTheme";

interface SidebarProps {
  activeConversationId: number | null;
  onSelectConversation: (id: number | null) => void;
  onClose?: () => void;
}

export default function Sidebar({ activeConversationId, onSelectConversation, onClose }: SidebarProps) {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [renamingId, setRenamingId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameRef = useRef<HTMLInputElement>(null);

  const { data: conversations, isLoading } = useListOpenaiConversations();
  const deleteMutation = useDeleteOpenaiConversation();
  const updateMutation = useUpdateOpenaiConversation();
  const { user, isSignedIn, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { theme, toggleTheme } = useTheme();
  const [, setLocation] = useLocation();

  const filteredConversations = useMemo(() => {
    if (!conversations) return [];
    if (!searchQuery.trim()) return conversations;
    const q = searchQuery.toLowerCase();
    return conversations.filter((c: any) => (c.title || "").toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const { pinned, others } = useMemo(() => {
    const p: any[] = [];
    const o: any[] = [];
    for (const c of filteredConversations as any[]) {
      if (c.pinned) p.push(c);
      else o.push(c);
    }
    return { pinned: p, others: o };
  }, [filteredConversations]);

  useEffect(() => {
    if (renamingId !== null && renameRef.current) {
      renameRef.current.focus();
      renameRef.current.select();
    }
  }, [renamingId]);

  const handleDelete = (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!confirm("Delete this conversation?")) return;
    deleteMutation.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
        if (activeConversationId === id) {
          onSelectConversation(null);
        }
      }
    });
  };

  const handleTogglePin = (e: React.MouseEvent, id: number, current: boolean) => {
    e.stopPropagation();
    updateMutation.mutate({ id, data: { pinned: !current } }, {
      onSuccess: () => queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() }),
    });
  };

  const handleStartRename = (e: React.MouseEvent, conv: any) => {
    e.stopPropagation();
    setRenamingId(conv.id);
    setRenameValue(conv.title || "");
  };

  const submitRename = (id: number) => {
    const next = renameValue.trim();
    if (!next) {
      setRenamingId(null);
      return;
    }
    updateMutation.mutate({ id, data: { title: next } }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
        setRenamingId(null);
      },
      onError: () => setRenamingId(null),
    });
  };

  const handleRenameKey = (e: React.KeyboardEvent<HTMLInputElement>, id: number) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitRename(id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setRenamingId(null);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    queryClient.clear();
    setLocation("/");
  };

  const renderItem = (conv: any) => (
    <div
      key={conv.id}
      onClick={() => renamingId === null && onSelectConversation(conv.id)}
      className={cn(
        "group relative flex flex-col gap-1 p-3 rounded-lg cursor-pointer transition-all duration-200",
        activeConversationId === conv.id
          ? "bg-primary/10 border border-primary/20 shadow-sm"
          : "hover:bg-sidebar-accent text-sidebar-foreground border border-transparent"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {conv.pinned ? (
            <Pin className="w-3.5 h-3.5 text-primary shrink-0" />
          ) : (
            <MessageSquare className={cn("w-4 h-4 shrink-0", activeConversationId === conv.id ? "text-primary" : "text-muted-foreground")} />
          )}
          {renamingId === conv.id ? (
            <input
              ref={renameRef}
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              onBlur={() => submitRename(conv.id)}
              onKeyDown={(e) => handleRenameKey(e, conv.id)}
              className="flex-1 bg-background border border-primary/40 rounded px-1.5 py-0.5 text-sm font-medium focus:outline-none focus:ring-1 focus:ring-primary/50"
              maxLength={120}
            />
          ) : (
            <span className="truncate text-sm font-medium" title={conv.title}>
              {conv.title || "New Conversation"}
            </span>
          )}
        </div>
        {renamingId === conv.id ? (
          <button
            onClick={(e) => { e.stopPropagation(); submitRename(conv.id); }}
            className="p-1 rounded hover:bg-primary/20 text-primary shrink-0"
            aria-label="Save rename"
          >
            <Check className="w-3.5 h-3.5" />
          </button>
        ) : (
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
            <button
              onClick={(e) => handleTogglePin(e, conv.id, conv.pinned)}
              className="p-1 rounded hover:bg-primary/15 text-muted-foreground hover:text-primary transition-all"
              title={conv.pinned ? "Unpin" : "Pin to top"}
            >
              {conv.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={(e) => handleStartRename(e, conv)}
              className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-foreground transition-all"
              title="Rename"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={(e) => handleDelete(e, conv.id)}
              className="p-1 hover:bg-destructive/20 hover:text-destructive rounded text-muted-foreground transition-all"
              disabled={deleteMutation.isPending}
              title="Delete"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
      <span className="text-[10px] text-muted-foreground pl-6">
        {formatDistanceToNow(new Date(conv.createdAt), { addSuffix: true })}
      </span>
    </div>
  );

  return (
    <aside className="w-full h-full flex flex-col bg-sidebar border-r border-sidebar-border">
      {/* Header */}
      <div className="p-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 font-bold text-lg tracking-tight">
          <img src="/logo.png" alt="RedGPT" className="w-7 h-7 rounded-lg object-cover" />
          <span>RedGPT</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={toggleTheme}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors md:hidden"
            aria-label="Toggle theme"
          >
            {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={onClose}
            className="md:hidden p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
            aria-label="Close sidebar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Navigation buttons */}
      <div className="px-3 pb-3 shrink-0 flex flex-col gap-2">
        <Button
          onClick={() => onSelectConversation(null)}
          className="w-full justify-start gap-2 h-10 bg-sidebar-accent hover:bg-sidebar-accent/80 text-sidebar-foreground border border-sidebar-border/50 shadow-sm transition-all"
          variant="secondary"
        >
          <PlusIcon className="w-4 h-4 text-primary" />
          <span className="font-medium">New Chat</span>
        </Button>
        <button
          onClick={() => setLocation("/image-studio")}
          className="w-full flex items-center gap-2 h-10 px-3 rounded-lg border border-sidebar-border/50 bg-sidebar-accent/50 hover:bg-sidebar-accent text-sidebar-foreground/80 hover:text-sidebar-foreground transition-all text-sm font-medium"
        >
          <ImageIcon className="w-4 h-4 text-primary/70" />
          <span>Image Studio</span>
          <span className="ml-auto text-[10px] bg-primary/15 text-primary px-1.5 py-0.5 rounded-full font-semibold">AI</span>
        </button>
      </div>

      {/* Search bar */}
      {isSignedIn && (
        <div className="px-3 pb-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search chats..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-sm bg-sidebar-accent/50 border-sidebar-border/50 placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-primary/40"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Conversation list */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        {!isSignedIn && isLoaded ? (
          <div className="text-center p-4 text-xs text-muted-foreground/70 mt-2">
            Sign in to save your chat history
          </div>
        ) : isLoading ? (
          <div className="flex justify-center p-4">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : filteredConversations.length === 0 ? (
          <div className="text-center p-4 text-sm text-muted-foreground mt-4">
            {searchQuery ? "No matching chats" : "No conversations yet"}
          </div>
        ) : (
          <>
            {pinned.length > 0 && (
              <>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-semibold px-2 pt-1 pb-0.5">
                  Pinned
                </div>
                {pinned.map(renderItem)}
                {others.length > 0 && (
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-semibold px-2 pt-3 pb-0.5">
                    Recent
                  </div>
                )}
              </>
            )}
            {others.map(renderItem)}
          </>
        )}
      </div>

      {/* User section at bottom */}
      {isLoaded && (
        <div className="shrink-0 p-3 border-t border-sidebar-border">
          {isSignedIn && user ? (
            <div className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-sidebar-accent transition-colors group">
              <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center shrink-0 overflow-hidden">
                {user.imageUrl ? (
                  <img src={user.imageUrl} alt={user.fullName || "User"} className="w-full h-full object-cover" />
                ) : (
                  <User className="w-4 h-4 text-primary" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {user.fullName || user.primaryEmailAddress?.emailAddress?.split("@")[0] || "User"}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">
                  {user.primaryEmailAddress?.emailAddress}
                </p>
              </div>
              <button
                onClick={handleSignOut}
                className="opacity-0 group-hover:opacity-100 p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-destructive/10 transition-all"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setLocation("/sign-in")}
              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-sidebar-accent transition-colors text-muted-foreground hover:text-foreground"
            >
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                <LogIn className="w-4 h-4" />
              </div>
              <span className="text-sm font-medium">Sign in</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
