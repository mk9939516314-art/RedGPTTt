import { useState, useRef, useEffect } from "react";
import { useGetOpenaiConversation, useCreateOpenaiConversation, getGetOpenaiConversationQueryKey, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import MessageItem from "./message-item";
import ChatInput from "./chat-input";
import { Loader2, Menu } from "lucide-react";

interface ChatAreaProps {
  activeConversationId: number | null;
  onConversationCreated: (id: number) => void;
  onOpenSidebar: () => void;
}

export default function ChatArea({ activeConversationId, onConversationCreated, onOpenSidebar }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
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
  }, [conversation?.messages, streamingContent, isStreaming]);

  const handleSendMessage = async (content: string) => {
    let convId = activeConversationId;

    if (!convId) {
      const title = content.slice(0, 50) + (content.length > 50 ? "..." : "");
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

    setIsStreaming(true);
    setStreamingContent("");

    try {
      const response = await fetch(`/api/openai/conversations/${convId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content })
      });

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
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
    }
  };

  return (
    <div className="flex flex-col h-full w-full">
      {/* Mobile top bar — only shown on small screens */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border/30 md:hidden shrink-0">
        <button
          onClick={onOpenSidebar}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 font-bold text-base tracking-tight">
          <div className="w-2.5 h-2.5 rounded-full bg-primary shadow-[0_0_8px_rgba(220,38,38,0.6)]" />
          <span>RedGPT</span>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto" ref={scrollRef}>
        <div className="max-w-3xl mx-auto px-4 py-6 md:px-8 md:py-8">
          {!activeConversationId && (
            <div className="flex flex-col items-center justify-center text-center pt-16 md:pt-24 animate-in fade-in slide-in-from-bottom-4 duration-700">
              <div className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-5 shadow-[0_0_30px_rgba(220,38,38,0.2)]">
                <div className="w-5 h-5 md:w-6 md:h-6 rounded-full bg-primary shadow-[0_0_15px_rgba(220,38,38,0.8)]" />
              </div>
              <h2 className="text-xl md:text-2xl font-bold text-foreground mb-2 tracking-tight">
                How can I help you today?
              </h2>
              <p className="text-sm md:text-base text-muted-foreground max-w-sm md:max-w-md">
                Start typing below to begin a new conversation. RedGPT is ready.
              </p>
            </div>
          )}

          {isLoading && activeConversationId && (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary/50" />
            </div>
          )}

          {conversation?.messages?.map((msg) => (
            <MessageItem key={msg.id} message={msg} />
          ))}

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

      {/* Input area */}
      <div className="shrink-0 px-4 pb-4 pt-2 md:px-8 md:pb-6 bg-gradient-to-t from-background via-background/95 to-transparent">
        <div className="max-w-3xl mx-auto">
          <ChatInput onSend={handleSendMessage} disabled={isStreaming} />
          <p className="text-center text-[11px] text-muted-foreground/50 mt-2">
            RedGPT can make mistakes. Consider checking important information.
          </p>
        </div>
      </div>
    </div>
  );
}
