import { useState, useRef, useEffect } from "react";
import { useUser } from "@clerk/react";
import { useGetOpenaiConversation, useCreateOpenaiConversation, getGetOpenaiConversationQueryKey, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import MessageItem from "./message-item";
import ChatInput, { type AttachedFile } from "./chat-input";
import AuthGateModal from "@/components/auth/auth-gate-modal";
import { useGuestMessageCount } from "@/hooks/useGuestMessageCount";
import { Loader2, Menu } from "lucide-react";

interface ChatAreaProps {
  activeConversationId: number | null;
  onConversationCreated: (id: number) => void;
  onOpenSidebar: () => void;
}

interface PendingMessage {
  content: string;
  attachments: Array<{ type: "image" | "file"; filename: string; mimeType: string; size: number; data?: string }>;
}

export default function ChatArea({ activeConversationId, onConversationCreated, onOpenSidebar }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const { isSignedIn, isLoaded: isAuthLoaded } = useUser();
  const { hasReachedLimit, increment } = useGuestMessageCount();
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
        const newConv = await createMutation.mutateAsync({ data: { title } });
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
      let response: Response;

      if (files.length > 0) {
        const formData = new FormData();
        formData.append("content", content);
        for (const af of files) {
          formData.append("files", af.file);
        }
        response = await fetch(`/api/openai/conversations/${convId}/messages`, {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch(`/api/openai/conversations/${convId}/messages`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
        });
      }

      if (!response.body) throw new Error("No response body");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;

      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });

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
                // Ignore parse errors on incomplete chunks
              }
            }
          }
        }
      }
    } catch (error) {
      console.error("Error streaming message:", error);
    } finally {
      setIsStreaming(false);
      setStreamingContent("");
      setPendingMessage(null);
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
    }
  };

  const isBlocked = !isSignedIn && hasReachedLimit;
  const { remaining } = useGuestMessageCount();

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

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="max-w-3xl mx-auto px-4 py-6 md:px-8 md:py-8">
          {!activeConversationId && !pendingMessage && (
            <div className="flex flex-col items-center justify-center text-center pt-16 md:pt-24 animate-in fade-in slide-in-from-bottom-4 duration-700">
              <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-primary/10 flex items-center justify-center mb-5 shadow-[0_0_30px_rgba(220,38,38,0.2)] p-2">
                <img src="/logo.png" alt="RedGPT" className="w-full h-full rounded-xl object-cover" />
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-foreground mb-2 tracking-tight">
                How can I help you today?
              </h2>
              <p className="text-sm md:text-base text-muted-foreground max-w-sm md:max-w-md">
                Chat, upload images, PDFs, spreadsheets, code files — RedGPT understands them all.
              </p>
            </div>
          )}

          {isLoading && activeConversationId && (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary/50" />
            </div>
          )}

          {conversation?.messages?.map((msg) => (
            <MessageItem key={msg.id} message={msg as any} />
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
