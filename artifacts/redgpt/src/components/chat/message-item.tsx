import { useState, useRef, useEffect } from "react";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  FileText, FileSpreadsheet, FileCode, Download,
  Copy, Check, Trash2, RefreshCw, Pencil, X,
  Volume2, Square,
} from "lucide-react";
import { useSpeechSynthesis } from "@/hooks/useVoice";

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
  isLast?: boolean;
  onRegenerate?: () => void;
  onDelete?: (id: number) => void;
  onEdit?: (id: number, newContent: string) => void;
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
      <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg bg-muted border border-border/30 text-xs text-muted-foreground">
        <span>🖼️</span>
        <span className="truncate">{attachment.filename}</span>
        <span className="shrink-0">{formatBytes(attachment.size)}</span>
      </div>
    );
  }

  const Icon = getFileIcon(attachment.mimeType, attachment.filename);
  return (
    <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg bg-muted border border-border/30 max-w-[220px]">
      <Icon className="w-4 h-4 text-primary shrink-0" />
      <div className="min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{attachment.filename}</p>
        <p className="text-[10px] text-muted-foreground">{formatBytes(attachment.size)}</p>
      </div>
    </div>
  );
}

interface CodeBlockProps {
  inline?: boolean;
  className?: string;
  children?: React.ReactNode;
}

function CodeBlock({ inline, className, children }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const text = String(children).replace(/\n$/, "");

  if (inline) {
    return <code className={className}>{children}</code>;
  }

  const language = className?.replace("language-", "") || "";

  const handleCopy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="relative group/code my-2 rounded-lg overflow-hidden border border-border/30 bg-zinc-950 dark:bg-zinc-950">
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900 dark:bg-zinc-900 border-b border-border/20">
        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
          {language || "code"}
        </span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[10px] text-zinc-400 hover:text-zinc-100 transition-colors"
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs leading-relaxed">
        <code className={cn(className, "text-zinc-100")}>{children}</code>
      </pre>
    </div>
  );
}

export default function MessageItem({ message, isStreaming, isLast, onRegenerate, onDelete, onEdit }: MessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState(message.content);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const { speak, stop, speakingMessageId } = useSpeechSynthesis();
  const isSpeaking = speakingMessageId === message.id;

  const isUser = message.role === "user";
  const attachments = message.attachments as MessageAttachment[] | null | undefined;

  useEffect(() => {
    if (editing && editRef.current) {
      editRef.current.focus();
      editRef.current.setSelectionRange(editValue.length, editValue.length);
      editRef.current.style.height = "auto";
      editRef.current.style.height = `${editRef.current.scrollHeight}px`;
    }
  }, [editing]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDelete = () => {
    if (onDelete && message.id > 0) onDelete(message.id);
  };

  const handleStartEdit = () => {
    setEditValue(message.content);
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setEditing(false);
    setEditValue(message.content);
  };

  const handleSaveEdit = () => {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === message.content) {
      setEditing(false);
      return;
    }
    if (onEdit && message.id > 0) {
      onEdit(message.id, trimmed);
    }
    setEditing(false);
  };

  const handleEditKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      handleCancelEdit();
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSaveEdit();
    }
  };

  const handleSpeak = () => {
    if (isSpeaking) stop();
    else speak(message.content, message.id);
  };

  const showActions = !isStreaming && message.id > 0 && !editing;

  return (
    <div className={cn(
      "w-full flex mb-5 animate-in fade-in slide-in-from-bottom-2 duration-300",
      isUser ? "justify-end" : "justify-start"
    )}>
      <div className={cn(
        "group max-w-[90%] sm:max-w-[80%] md:max-w-[75%]",
      )}>
        <div className={cn(
          "rounded-2xl px-4 py-3 md:px-5 md:py-4",
          isUser
            ? "bg-secondary text-secondary-foreground rounded-tr-sm"
            : "bg-card text-card-foreground border border-border/40 shadow-sm rounded-tl-sm"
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
          {attachments && attachments.length > 0 && !editing && (
            <div className={cn("flex flex-wrap gap-2 mb-2", isUser && "justify-end")}>
              {attachments.map((att, i) => (
                <AttachmentDisplay key={i} attachment={att} />
              ))}
            </div>
          )}

          {/* EDITING UI */}
          {editing ? (
            <div className="space-y-2">
              <textarea
                ref={editRef}
                value={editValue}
                onChange={(e) => {
                  setEditValue(e.target.value);
                  if (editRef.current) {
                    editRef.current.style.height = "auto";
                    editRef.current.style.height = `${editRef.current.scrollHeight}px`;
                  }
                }}
                onKeyDown={handleEditKey}
                className="w-full bg-background/60 border border-border rounded-lg px-3 py-2 text-sm md:text-base resize-none focus:outline-none focus:ring-2 focus:ring-primary/40 min-h-[60px]"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  onClick={handleCancelEdit}
                  className="px-3 py-1.5 rounded-md text-xs font-medium hover:bg-muted text-muted-foreground transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveEdit}
                  disabled={!editValue.trim() || editValue.trim() === message.content}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Save & Submit
                </button>
              </div>
            </div>
          ) : (
            <>
              {message.content && message.content !== "[File attachment]" && (
                <div className={cn(
                  "prose prose-sm dark:prose-invert max-w-none break-words text-sm md:text-base",
                  "prose-pre:p-0 prose-pre:bg-transparent prose-pre:my-0",
                  "prose-code:before:content-none prose-code:after:content-none",
                  isUser && "prose-p:leading-relaxed"
                )}>
                  {isUser ? (
                    <p className="whitespace-pre-wrap m-0">{message.content}</p>
                  ) : (
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        code: CodeBlock as any,
                      }}
                    >
                      {message.content || (isStreaming ? "▍" : "")}
                    </ReactMarkdown>
                  )}
                  {isStreaming && message.content && <span className="inline-block w-1 h-4 bg-primary ml-0.5 animate-pulse" />}
                </div>
              )}

              {message.content === "[File attachment]" && (!attachments || attachments.length === 0) && (
                <p className="text-sm text-muted-foreground italic">File attached</p>
              )}
            </>
          )}
        </div>

        {/* Action buttons row */}
        {showActions && (
          <div className={cn(
            "flex items-center gap-1.5 mt-2 px-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity",
            isUser ? "justify-end" : "justify-start"
          )}>
            <button
              onClick={handleCopy}
              className="w-7 h-7 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground transition-all"
              title="Copy message"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            </button>

            {/* TTS for assistant messages */}
            {!isUser && (
              <button
                onClick={handleSpeak}
                className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary transition-all",
                  isSpeaking ? "text-primary" : "text-muted-foreground hover:text-foreground"
                )}
                title={isSpeaking ? "Stop reading" : "Read aloud"}
              >
                {isSpeaking ? <Square className="w-3 h-3 fill-current" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
            )}

            {/* Edit user messages */}
            {isUser && onEdit && (
              <button
                onClick={handleStartEdit}
                className="w-7 h-7 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground transition-all"
                title="Edit message"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}

            {!isUser && isLast && onRegenerate && (
              <button
                onClick={onRegenerate}
                className="w-7 h-7 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary text-muted-foreground hover:text-foreground transition-all"
                title="Regenerate response"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            {onDelete && (
              <button
                onClick={handleDelete}
                className="w-7 h-7 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-all"
                title="Delete message"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
