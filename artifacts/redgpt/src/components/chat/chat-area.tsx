import { useState, useRef, useEffect } from "react";
import { useUser } from "@clerk/react";
import { useGetOpenaiConversation, useCreateOpenaiConversation, getGetOpenaiConversationQueryKey, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import MessageItem from "./message-item";
import ChatInput, { type AttachedFile } from "./chat-input";
import ChatHeader from "./chat-header";
import AuthGateModal from "@/components/auth/auth-gate-modal";
import { useGuestMessageCount } from "@/hooks/useGuestMessageCount";
import { useModel } from "@/hooks/useModel";
import { Loader2, Menu, Sparkles, Code2, Languages, BookOpen, Lightbulb, PenLine } from "lucide-react";

interface ChatAreaProps {
  activeConversationId: number | null;
  onConversationCreated: (id: number) => void;
  onOpenSidebar: () => void;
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

export default function ChatArea({ activeConversationId, onConversationCreated, onOpenSidebar }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const { isSignedIn, isLoaded: isAuthLoaded } = useUser();
  const { hasReachedLimit, increment, remaining } = useGuestMessageCount();
  const { model } = useModel();
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [pendingMessage, setPendingMessage] = useState<PendingMessage | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: conversation, isLoading } = useGetOpenaiConversation(
    activeConversationId as number,
    { query: { enabled: !!activeConversationId, queryKey: getGetOpenaiConversationQueryKey(activeConversationId as number) } }
  );

  const createMutation = useCreateOpenaiConversation();

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamingContent, isStreaming, pendingMessage]);

  const streamFromUrl = async (url: string, init: RequestInit) => {
    const response = await fetch(url, init);
    if (!response.body) throw new Error("No response body");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let done = false;
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      done = readerDone;
      if (value) {
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            const dataStr = line.replace("data: ", "").trim();
            if (!dataStr) continue;
            try {
              const data = JSON.parse(dataStr);
              if (data.done) {
                done = true;
              } else if (data.content) {
                setStreamingContent((prev) => prev + data.content);
              }
            } catch {
              // ignore parse errors on partial chunks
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
        const newConv = await createMutation.mutateAsync({ data: { title, model } });
        convId = newConv.id;
        onConversationCreated(convId);
        queryClient.invalidateQueries({ queryKey: getListOpenaiConversationsQueryKey() });
      } catch (err) {
        console.error("Failed to create conversation", err);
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

    try {
      let init: RequestInit;
      if (files.length > 0) {
        const formData = new FormData();
        formData.append("content", content);
        formData.append("model", model);
        for (const af of files) {
          formData.append("files", af.file);
        }
        init = { method: "POST", body: formData };
      } else {
        init = {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content, model }),
        };
      }
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
      await streamFromUrl(`/api/openai/conversations/${convId}/messages`, init);
    } catch (error) {
      console.error("Error streaming message:", error);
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
    try {
      await streamFromUrl(`/api/openai/conversations/${activeConversationId}/regenerate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model }),
      });
    } catch (err) {
      console.error("Regenerate error:", err);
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

  return (
    <div className="flex flex-col h-full w-full">
      {showAuthGate && <AuthGateModal onClose={() => setShowAuthGate(false)} />}

      {/* Mobile top bar */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/30 md:hidden shrink-0">
        <button
          onClick={onOpenSidebar}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 font-bold text-base tracking-tight">
          <img src="/logo.png" alt="RedGPT" className="w-6 h-6 rounded-md object-cover" />
          <span>RedGPT</span>
        </div>
      </div>

      {/* Desktop header with model selector / theme / export */}
      <ChatHeader
        conversationId={activeConversationId}
        conversationTitle={conversation?.title}
      />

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
              <p className="text-sm md:text-base text-muted-foreground max-w-sm md:max-w-md mb-8">
                Chat, code, brainstorm, translate — RedGPT does it all.
              </p>

              {/* Suggested prompts grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl mt-2">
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
            />
          ))}

          {/* Optimistic pending message */}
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
          <ChatInput onSend={handleSendMessage} disabled={isStreaming || isBlocked} />
          <p className="text-center text-[11px] text-muted-foreground/50 mt-2">
            Attach images, PDFs, docs, spreadsheets, code and more · RedGPT can make mistakes
          </p>
        </div>
      </div>
    </div>
  );
}
