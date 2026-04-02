import { useState, useRef, useEffect } from "react";
import { useGetOpenaiConversation, useCreateOpenaiConversation, getGetOpenaiConversationQueryKey, getListOpenaiConversationsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import MessageItem from "./message-item";
import ChatInput from "./chat-input";
import { Loader2 } from "lucide-react";

interface ChatAreaProps {
  activeConversationId: number | null;
  onConversationCreated: (id: number) => void;
}

export default function ChatArea({ activeConversationId, onConversationCreated }: ChatAreaProps) {
  const queryClient = useQueryClient();
  const [streamingContent, setStreamingContent] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  
  const { data: conversation, isLoading } = useGetOpenaiConversation(
    activeConversationId as number,
    { query: { enabled: !!activeConversationId, queryKey: getGetOpenaiConversationQueryKey(activeConversationId as number) } }
  );

  const createMutation = useCreateOpenaiConversation();

  // Auto-scroll to bottom when new messages arrive or streaming content updates
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [conversation?.messages, streamingContent, isStreaming]);

  const handleSendMessage = async (content: string) => {
    let convId = activeConversationId;
    
    // Create new conversation if none exists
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

    // Optimistically update UI to show user message immediately (optional, skipping for simpler stream handling here, relying on refetch later)
    // Actually, since we need to show the user message immediately while streaming, let's just let the fetch happen. 
    // We can add a temporary user message to the UI or just trigger a refetch of messages, wait for it, then stream.
    // Let's manually trigger a refetch immediately so the user message appears if we can.
    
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

      // Invalidate to fetch the user's message that was just created on the server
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
              } catch (e) {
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
      // Refresh messages
      queryClient.invalidateQueries({ queryKey: getGetOpenaiConversationQueryKey(convId) });
    }
  };

  return (
    <div className="flex flex-col h-full w-full relative">
      {/* Messages area */}
      <div className="flex-1 overflow-y-auto p-4 md:p-8" ref={scrollRef}>
        {!activeConversationId && (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-80 animate-in fade-in slide-in-from-bottom-4 duration-1000">
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-6 shadow-[0_0_30px_rgba(220,38,38,0.2)]">
              <div className="w-6 h-6 rounded-full bg-primary shadow-[0_0_15px_rgba(220,38,38,0.8)]" />
            </div>
            <h2 className="text-2xl font-bold text-foreground mb-2 tracking-tight">How can I help you today?</h2>
            <p className="text-muted-foreground max-w-md">
              Start typing below to begin a new conversation. RedGPT is ready.
            </p>
          </div>
        )}

        {isLoading && activeConversationId && (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary/50" />
          </div>
        )}

        {conversation?.messages?.map((msg) => (
          <MessageItem key={msg.id} message={msg} />
        ))}

        {isStreaming && (
          <MessageItem 
            message={{ id: -1, role: "assistant", content: streamingContent, createdAt: new Date().toISOString(), conversationId: activeConversationId || 0 }} 
            isStreaming={true} 
          />
        )}
      </div>

      {/* Input area */}
      <div className="p-4 bg-gradient-to-t from-background via-background to-transparent pt-10">
        <div className="max-w-4xl mx-auto">
          <ChatInput onSend={handleSendMessage} disabled={isStreaming} />
        </div>
      </div>
    </div>
  );
}
