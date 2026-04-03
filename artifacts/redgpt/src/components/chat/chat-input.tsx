import { useState, useRef, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { ArrowUpIcon, Paperclip, X, FileText, FileSpreadsheet, FileCode, Image } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface AttachedFile {
  file: File;
  preview?: string;
  id: string;
}

interface ChatInputProps {
  onSend: (content: string, files: AttachedFile[]) => void;
  disabled?: boolean;
}

function getFileIcon(mimeType: string, filename: string) {
  if (mimeType.startsWith("image/")) return Image;
  if (mimeType === "application/pdf") return FileText;
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || filename.endsWith(".csv") || filename.endsWith(".xlsx") || filename.endsWith(".xls")) return FileSpreadsheet;
  if (mimeType.startsWith("text/") || mimeType.includes("javascript") || mimeType.includes("json")) return FileCode;
  return FileText;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ChatInput({ onSend, disabled }: ChatInputProps) {
  const [content, setContent] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const adjustHeight = () => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
    }
  };

  useEffect(() => {
    adjustHeight();
  }, [content]);

  const handleFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const newFiles: AttachedFile[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 10 * 1024 * 1024) {
        alert(`${file.name} is too large (max 10MB)`);
        continue;
      }
      const id = Math.random().toString(36).slice(2);
      const attached: AttachedFile = { file, id };
      if (file.type.startsWith("image/")) {
        attached.preview = URL.createObjectURL(file);
      }
      newFiles.push(attached);
    }
    setAttachedFiles(prev => [...prev, ...newFiles]);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    handleFiles(e.dataTransfer.files);
  }, [handleFiles]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const removeFile = (id: string) => {
    setAttachedFiles(prev => {
      const removed = prev.find(f => f.id === id);
      if (removed?.preview) URL.revokeObjectURL(removed.preview);
      return prev.filter(f => f.id !== id);
    });
  };

  const handleSend = () => {
    if ((!content.trim() && attachedFiles.length === 0) || disabled) return;
    onSend(content.trim(), attachedFiles);
    setContent("");
    setAttachedFiles([]);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          const dt = new DataTransfer();
          dt.items.add(file);
          handleFiles(dt.files);
        }
      }
    }
  };

  const canSend = (content.trim().length > 0 || attachedFiles.length > 0) && !disabled;

  return (
    <div
      className="flex flex-col w-full border border-border/50 bg-card shadow-sm rounded-2xl overflow-hidden focus-within:ring-1 focus-within:ring-primary/50 transition-all"
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {/* File previews */}
      {attachedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {attachedFiles.map((af) => {
            const Icon = getFileIcon(af.file.type, af.file.name);
            return (
              <div key={af.id} className="relative group">
                {af.preview ? (
                  <div className="relative">
                    <img
                      src={af.preview}
                      alt={af.file.name}
                      className="h-16 w-16 object-cover rounded-lg border border-border/40"
                    />
                    <button
                      onClick={() => removeFile(af.id)}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-zinc-800 border border-border/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-2.5 h-2.5 text-foreground" />
                    </button>
                  </div>
                ) : (
                  <div className="relative flex items-center gap-2 px-3 py-2 rounded-lg bg-zinc-800/60 border border-border/40 max-w-[180px]">
                    <Icon className="w-4 h-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-foreground truncate">{af.file.name}</p>
                      <p className="text-[10px] text-muted-foreground">{formatBytes(af.file.size)}</p>
                    </div>
                    <button
                      onClick={() => removeFile(af.id)}
                      className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-zinc-800 border border-border/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X className="w-2.5 h-2.5 text-foreground" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Input row */}
      <div className="relative flex items-end">
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          className={cn(
            "absolute left-2 bottom-2.5 p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent transition-colors",
            disabled && "opacity-40 cursor-not-allowed"
          )}
          title="Attach file or image"
        >
          <Paperclip className="w-4 h-4 md:w-5 md:h-5" />
        </button>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.json,.js,.ts,.py,.html,.css,.xml,.yaml,.yml,.sh,.env,.zip"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />

        <Textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          placeholder="Message RedGPT... (attach files, images, PDFs)"
          className="min-h-[52px] md:min-h-[56px] max-h-[180px] w-full resize-none border-0 focus-visible:ring-0 bg-transparent py-3.5 pl-10 pr-14 text-sm md:text-base"
          rows={1}
          disabled={disabled}
        />

        <div className="absolute right-2 bottom-2">
          <Button
            size="icon"
            onClick={handleSend}
            disabled={!canSend}
            className="h-9 w-9 md:h-10 md:w-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-all disabled:opacity-40 disabled:bg-muted disabled:text-muted-foreground"
          >
            <ArrowUpIcon className="w-4 h-4 md:w-5 md:h-5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
