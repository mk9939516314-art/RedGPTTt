import { useState, useRef, useEffect, useCallback } from "react";
import { useUser } from "@clerk/react";
import {
  useGetOpenaiConversation,
  useCreateOpenaiConversation,
  getGetOpenaiConversationQueryKey,
  getListOpenaiConversationsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import MessageItem from "./message-item";
import ChatInput, { type AttachedFile, type ChatInputHandle } from "./chat-input";
import ChatHeader from "./chat-header";
import SettingsModal from "./settings-modal";
import AuthGateModal from "@/components/auth/auth-gate-modal";
import { useGuestMessageCount } from "@/hooks/useGuestMessageCount";
import { useModel } from "@/hooks/useModel";
import { useMode } from "@/hooks/useMode";
import { useMemory } from "@/hooks/useMemory";
import { useTheme } from "@/hooks/useTheme";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { Loader2, Menu, Sparkles, Code2, Languages, BookOpen, Lightbulb, PenLine, AlertTriangle } from "lucide-react";

interface ChatAreaProps {
  activeConversationId: number | null;
  onConversationCreated: (id: number) => void;
  onOpenSidebar: () => void;
  onNewChat?: () => void;
}

interface PendingMessage {
  content: string;
  attachments: Array<{ type: "image" | "file"; filename: string; mimeType: string; size: number; data?: string }>;
}

const SUGGESTED_PROMPTS = [
  { icon: Code2, label: "Explain a code snippet", prompt: "Can you explain how async/await works in JavaScript with a simple example?" },
  { icon: PenLine, label: "Help me write", prompt: "Write a professional email asking for a project deadline extension." },
  { icon: Lightbulb, label: "Brainstorm ideas", prompt: "Give me 5 unique startup ideas in the AI productivity space." },
  { icon: Languages, label: "Translate text", prompt: "Translate 'Hello, how are you today?' into French, Spanish, German, and Japanese." },
  { icon: BookOpen, label: "Summarize", prompt: "Summarize the key principles of effective time management in 5 bullet points." },
  { icon: Sparkles, label: "Get creative", prompt: "Write a short, suspenseful story (under 200 words) about a detective who can read minds." },
];

export default function ChatArea({ activeConversationId, onConversationCreated, onOpenSidebar, onNewChat }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const { isSignedIn, isLoaded: isAuthLoaded } = useUser();
  const { hasReachedLimit, increment, remaining } = useGuestMessageCount();
  const { model } = useModel();
  const { mode, currentMode } = useMode();
  const memory = useMemory();
  const { toggleTheme } = useTheme();

  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [pendingMessage, setPendingMessage] = useState<PendingMessage | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<ChatInputHandle>(null);

  const { data: conversation, isLoading } = useGetOpenaiConversation(
    activeConversationId as number,
    { query: { enabled: !!activeConversationId, queryKey: getGetOpenaiConversationQueryKey(activeConversationId as number) } }
  );

  const createMutation = useCreateOpenaiConversation();

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onNewChat: () => onNewChat?.(),
    onFocusInput: () => inputRef.current?.focus(),
    onToggleSidebar: () => onOpenSidebar(),
    onShowShortcuts: () => setShowSettings(true),
    onToggleTheme: () => toggleTheme(),
  });

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamingContent, isStreaming, pendingMessage]);

  const memoryParams = useCallback(() => ({
    memoryEnabled: memory.enabled,
    memoryContext: memory.enabled ? memory.content : "",
  }), [memory.enabled, memory.content]);

  const streamFromUrl = async (url: string, init: RequestInit) => {
    setStreamError(null);
    const response = await fetch(url, init);
    if (!response.ok) {
      throw new Error(`Request failed: ${response.status} ${response.statusText}`);
    }
    if (!response.body) throw new Error("No response body");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let done = false;
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      done = readerDone;
      if (value) {
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";
        for (const ev of events) {
          for (const line of ev.split("\n")) {
            if (line.startsWith("data: ")) {
              const dataStr = line.slice(6).trim();
              if (!dataStr) continue;
              try {
                const data = JSON.parse(dataStr);
                if (data.error) {
                  setStreamError(String(data.error));
                } else if (data.done) {
                  done = true;
                } else if (data.content) {
                  setStreamingContent((prev) => prev + data.content);
                }
              } catch {
                // ignore parse errors
              }
            }
          }
        }
      }
    }
  };

  const handleSendMessage = async (content: string, files: AttachedFile[]) => {
    if (!content.trim() && files.length === 0) return;

    if (!isSignedIn && hasReachedLimit) {
      setShowAuthGate(true);
      return;
    }

    let convId = activeConversationId;

    if (!convId) {
      const title = (content || files[0]?.file.name || "New conversation").slice(0, 50);
      try {
        const newConv = await createMutation.mutateAsync({ data: { title, model, mode } });
        convId = newConv.id;
        onConversationCreated(convId);
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      } catch (err) {
        console.error("Failed to create conversation", err);
        setStreamError("Couldn't create the conversation. Please try again.");
        return;
      }
    }

    if (!isSignedIn) increment();

    const pendingAttachments = files.map(af => ({
      type: (af.file.type.startsWith("image/") ? "image" : "file") as "image" | "file",
      filename: af.file.name,
      mimeType: af.file.type,
      size: af.file.size,
      data: af.preview,
    }));
    setPendingMessage({ content, attachments: pendingAttachments });

    setIsStreaming(true);
    setStreamingContent("");

    const mp = memoryParams();

    try {
      let init: RequestInit;
      if (files.length > 0) {
        const formData = new FormData();
        formData.append("content", content);
        formData.append("model", model);
        formData.append("mode", mode);
        formData.append("memoryEnabled", String(mp.memoryEnabled));
        formData.append("memoryContext", mp.memoryContext);
        for (const af of files) {
          formData.append("files", af.file);
        }
        init = { method: "POST", body: formData };
      } else {
        init = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, model, mode, ...mp }),
        };
      }
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
      await streamFromUrl(`/api/openai/conversations/${convId}/messages`, init);
    } catch (error: any) {
      console.error("Error streaming message:", error);
      setStreamError(error?.message || "Something went wrong. Please try again.");
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      setPendingMessage(null);
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
    }
  };

  const handleRegenerate = async () => {
    if (!activeConversationId || isStreaming) return;
    setIsStreaming(true);
    setStreamingContent("");
    const mp = memoryParams();
    try {
      await streamFromUrl(`/api/openai/conversations/${activeConversationId}/regenerate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, mode, ...mp }),
      });
    } catch (err: any) {
      console.error("Regenerate error:", err);
      setStreamError(err?.message || "Couldn't regenerate. Please try again.");
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(activeConversationId) });
    }
  };

  const handleEditMessage = async (messageId: number, newContent: string) => {
    if (!activeConversationId || isStreaming) return;
    setIsStreaming(true);
    setStreamingContent("");
    const mp = memoryParams();
    try {
      await streamFromUrl(
        `/api/openai/conversations/${activeConversationId}/messages/${messageId}/edit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: newContent, model, mode, ...mp }),
        }
      );
    } catch (err: any) {
      console.error("Edit error:", err);
      setStreamError(err?.message || "Couldn't edit the message. Please try again.");
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(activeConversationId) });
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    if (!activeConversationId) return;
    try {
      await fetch(`/api/openai/conversations/${activeConversationId}/messages/${messageId}`, {
        method: "DELETE",
      });
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(activeConversationId) });
    } catch (err) {
      console.error("Delete error:", err);
    }
  };

  const handlePromptClick = (prompt: string) => {
    handleSendMessage(prompt, []);
  };

  const isBlocked = !isSignedIn && hasReachedLimit;
  const messages = conversation?.messages || [];
  const lastAssistantId = [...messages].reverse().find((m: any) => m.role === "assistant")?.id;
  const ModeIcon = currentMode.icon;

  return (
    <div className="flex flex-col h-full w-full">
      {showAuthGate && <AuthGateModal onClose={() => setShowAuthGate(false)} />}
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} />

      {/* Mobile top bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/30 md:hidden shrink-0">
        <button
          onClick={onOpenSidebar}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 font-bold text-base tracking-tight flex-1">
          <img src="/logo.png" alt="RedGPT" className="w-6 h-6 rounded-md object-cover" />
          <span>RedGPT</span>
        </div>
        <button
          onClick={() => setShowSettings(true)}
          className="text-xs px-2 py-1 rounded-md bg-secondary/60 text-muted-foreground hover:text-foreground"
          title="Settings"
        >
          <ModeIcon className={`w-4 h-4 ${currentMode.accent}`} />
        </button>
      </div>

      {/* Desktop header with model + mode + theme + settings + export */}
      <ChatHeader
        conversationId={activeConversationId}
        conversationTitle={conversation?.title}
        onOpenSettings={() => setShowSettings(true)}
      />

      {/* Memory active indicator */}
      {memory.enabled && memory.content && (
        <div className="hidden md:flex items-center justify-center gap-1.5 text-[10px] text-primary/70 bg-primary/5 border-b border-primary/10 py-1">
          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
          Memory active — RedGPT remembers your preferences
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto scroll-smooth" ref={scrollRef}>
        <div className="max-w-3xl mx-auto px-4 py-6 md:px-8 md:py-8">
          {!activeConversationId && !pendingMessage && (
            <div className="flex flex-col items-center justify-center text-center pt-12 md:pt-20 animate-in fade-in slide-in-from-bottom-4 duration-700">
              <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-primary/10 flex items-center justify-center mb-5 shadow-[0_0_30px_rgba(220,38,38,0.2)] p-2">
                <img src="/logo.png" alt="RedGPT" className="w-full h-full rounded-xl object-cover" />
              </div>
              <h2 className="text-xl md:text-3xl font-bold text-foreground mb-2 tracking-tight">
                How can I help you today?
              </h2>
              <p className="text-sm md:text-base text-muted-foreground max-w-sm md:max-w-md mb-2">
                Chat, code, brainstorm, translate — RedGPT does it all.
              </p>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground/70 mb-8">
                <ModeIcon className={`w-3 h-3 ${currentMode.accent}`} />
                <span>{currentMode.name}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl">
                {SUGGESTED_PROMPTS.map((sp, i) => (
                  <button
                    key={i}
                    onClick={() => handlePromptClick(sp.prompt)}
                    disabled={isBlocked}
                    className="group flex items-start gap-3 p-3.5 rounded-xl border border-border/40 bg-card/40 hover:bg-card hover:border-primary/30 transition-all text-left disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary/20 transition-colors">
                      <sp.icon className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{sp.label}</p>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{sp.prompt}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLoading && activeConversationId && (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary/50" />
            </div>
          )}

          {messages.map((msg: any) => (
            <MessageItem
              key={msg.id}
              message={msg}
              isLast={msg.id === lastAssistantId}
              onRegenerate={msg.id === lastAssistantId && !isStreaming ? handleRegenerate : undefined}
              onDelete={handleDeleteMessage}
              onEdit={msg.role === "user" && !isStreaming ? handleEditMessage : undefined}
            />
          ))}

          {pendingMessage && (
            <MessageItem
              message={{
                id: -2,
                role: "user",
                content: pendingMessage.content,
                attachments: pendingMessage.attachments,
                createdAt: new Date().toISOString(),
                conversationId: activeConversationId || 0,
              }}
            />
          )}

          {isStreaming && (
            <MessageItem
              message={{
                id: -1,
                role: "assistant",
                content: streamingContent,
                createdAt: new Date().toISOString(),
                conversationId: activeConversationId || 0
              }}
              isStreaming={true}
            />
          )}

          {/* Stream error banner */}
          {streamError && !isStreaming && (
            <div className="my-4 flex items-start gap-2 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-medium">{streamError}</p>
                {activeConversationId && (
                  <button
                    onClick={() => { setStreamError(null); handleRegenerate(); }}
                    className="mt-1 underline text-xs hover:no-underline"
                  >
                    Retry
                  </button>
                )}
              </div>
              <button
                onClick={() => setStreamError(null)}
                className="text-destructive/60 hover:text-destructive"
              >
                ×
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Guest countdown banner */}
      {isAuthLoaded && !isSignedIn && remaining > 0 && remaining <= 3 && (
        <div className="shrink-0 px-4 pt-2">
          <div className="max-w-3xl mx-auto">
            <p className="text-center text-xs text-amber-500/70 bg-amber-500/5 border border-amber-500/10 rounded-lg py-2 px-3">
              {remaining === 1
                ? "Last free message — sign in to keep chatting"
                : `${remaining} free messages left — sign in for unlimited access`}
            </p>
          </div>
        </div>
      )}

      {isAuthLoaded && isBlocked && (
        <div className="shrink-0 px-4 pt-2">
          <div className="max-w-3xl mx-auto">
            <button
              onClick={() => setShowAuthGate(true)}
              className="w-full text-center text-xs text-primary/80 bg-primary/5 border border-primary/20 rounded-lg py-2.5 px-3 hover:bg-primary/10 transition-colors cursor-pointer"
            >
              You've used your free messages — <span className="font-semibold underline">Sign in to continue</span>
            </button>
          </div>
        </div>
      )}

      {/* Input area */}
      <div className="shrink-0 px-4 pb-4 pt-2 md:px-8 md:pb-6 bg-gradient-to-t from-background via-background/95 to-transparent">
        <div className="max-w-3xl mx-auto">
          <ChatInput ref={inputRef} onSend={handleSendMessage} disabled={isStreaming || isBlocked} />
          <p className="text-center text-[11px] text-muted-foreground/50 mt-2">
            Attach files · Voice input · Press <kbd className="px-1 py-0.5 rounded bg-secondary/60 text-foreground/70 text-[9px] font-mono">/</kbd> to focus · RedGPT can make mistakes
          </p>
        </div>
      </div>
    </div>
  );
}
