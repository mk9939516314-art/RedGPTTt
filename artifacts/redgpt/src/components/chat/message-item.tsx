import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { FileText, FileSpreadsheet, FileCode, Download } from "lucide-react";

interface MessageAttachment {
  type: "image" | "file";
  filename: string;
  mimeType: string;
  size: number;
  data?: string;
}

interface Message {
  id: number;
  role: string;
  content: string;
  attachments?: MessageAttachment[] | null;
  createdAt: string;
  conversationId?: number;
}

interface MessageItemProps {
  message: Message;
  isStreaming?: boolean;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string, filename: string) {
  if (mimeType === "application/pdf") return FileText;
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || filename.endsWith(".csv") || filename.endsWith(".xlsx")) return FileSpreadsheet;
  if (mimeType.startsWith("text/") || mimeType.includes("javascript") || mimeType.includes("json")) return FileCode;
  return FileText;
}

function AttachmentDisplay({ attachment }: { attachment: MessageAttachment }) {
  if (attachment.type === "image" && attachment.data) {
    return (
      <div className="relative inline-block mt-1">
        <img
          src={attachment.data}
          alt={attachment.filename}
          className="max-w-[260px] max-h-[260px] rounded-lg border border-border/30 object-cover"
        />
        <a
          href={attachment.data}
          download={attachment.filename}
          className="absolute top-1.5 right-1.5 p-1 bg-black/50 rounded-md hover:bg-black/70 transition-colors"
          title="Download"
        >
          <Download className="w-3 h-3 text-white" />
        </a>
      </div>
    );
  }

  if (attachment.type === "image" && !attachment.data) {
    return (
      <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg bg-zinc-800/60 border border-border/30 text-xs text-muted-foreground">
        <span>🖼️</span>
        <span className="truncate">{attachment.filename}</span>
        <span className="shrink-0">{formatBytes(attachment.size)}</span>
      </div>
    );
  }

  const Icon = getFileIcon(attachment.mimeType, attachment.filename);
  return (
    <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg bg-zinc-800/60 border border-border/30 max-w-[220px]">
      <Icon className="w-4 h-4 text-primary shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{attachment.filename}</p>
        <p className="text-[10px] text-muted-foreground">{formatBytes(attachment.size)}</p>
      </div>
    </div>
  );
}

export default function MessageItem({ message, isStreaming }: MessageItemProps) {
  const isUser = message.role === "user";
  const attachments = message.attachments as MessageAttachment[] | null | undefined;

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

        {/* Attachments */}
        {attachments && attachments.length > 0 && (
          <div className={cn("flex flex-wrap gap-2 mb-2", isUser && "justify-end")}>
            {attachments.map((att, i) => (
              <AttachmentDisplay key={i} attachment={att} />
            ))}
          </div>
        )}

        {/* Text content */}
        {message.content && message.content !== "[File attachment]" && (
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
        )}

        {/* File-only message with no text */}
        {message.content === "[File attachment]" && (!attachments || attachments.length === 0) && (
          <p className="text-sm text-muted-foreground italic">File attached</p>
        )}
      </div>
    </div>
  );
}
