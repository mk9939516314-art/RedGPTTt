import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

interface Message {
  id: number;
  role: string;
  content: string;
  createdAt: string;
  conversationId?: number;
}

interface MessageItemProps {
  message: Message;
  isStreaming?: boolean;
}

export default function MessageItem({ message, isStreaming }: MessageItemProps) {
  const isUser = message.role === "user";

  return (
    <div className={cn(
      "w-full flex mb-5 animate-in fade-in slide-in-from-bottom-2 duration-300",
      isUser ? "justify-end" : "justify-start"
    )}>
      <div className={cn(
        "max-w-[90%] sm:max-w-[80%] md:max-w-[75%] rounded-2xl px-4 py-3 md:px-5 md:py-4",
        isUser
          ? "bg-secondary text-secondary-foreground rounded-tr-sm"
          : "bg-card/50 text-foreground border border-border/40 shadow-sm rounded-tl-sm"
      )}>
        {!isUser && (
          <div className="flex items-center gap-2 mb-2">
            <img
              src="/logo.png"
              alt="RedGPT"
              className={cn(
                "w-4 h-4 rounded-sm object-cover shrink-0",
                isStreaming && "animate-pulse"
              )}
            />
            <span className="text-xs font-bold uppercase tracking-wider text-primary">RedGPT</span>
          </div>
        )}
        <div className={cn(
          "prose prose-sm dark:prose-invert max-w-none break-words text-sm md:text-base",
          isUser && "prose-p:leading-relaxed"
        )}>
          {isUser ? (
            <p className="whitespace-pre-wrap m-0">{message.content}</p>
          ) : (
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {message.content || (isStreaming ? "Thinking..." : "")}
            </ReactMarkdown>
          )}
        </div>
      </div>
    </div>
  );
}
