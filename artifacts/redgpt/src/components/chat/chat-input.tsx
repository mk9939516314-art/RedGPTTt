import { useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from "react";
import { Button } from "@/components/ui/button";
import { ArrowUpIcon, Paperclip, X, FileText, FileSpreadsheet, FileCode, Image as ImageIcon, Mic, MicOff } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useSpeechRecognition } from "@/hooks/useVoice";

export interface AttachedFile {
  file: File;
  preview?: string;
  id: string;
}

export interface ChatInputHandle {
  focus: () => void;
}

interface ChatInputProps {
  onSend: (content: string, files: AttachedFile[]) => void;
  disabled?: boolean;
}

function getFileIcon(mimeType: string, filename: string) {
  if (mimeType.startsWith("image/")) return ImageIcon;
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

const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(
  { onSend, disabled }: ChatInputProps,
  ref
) {
  const [content, setContent] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastTranscriptRef = useRef<string>("");
  const speech = useSpeechRecognition();

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }), []);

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

  // Append speech transcript deltas to content
  useEffect(() => {
    if (!speech.isListening) return;
    if (speech.transcript && speech.transcript !== lastTranscriptRef.current) {
      const delta = speech.transcript.slice(lastTranscriptRef.current.length);
      lastTranscriptRef.current = speech.transcript;
      if (delta) {
        setContent((prev) => (prev + delta).replace(/\s+/g, " ").replace(/^\s/, ""));
      }
    }
  }, [speech.transcript, speech.isListening]);

  // Stop voice on Escape
  useEffect(() => {
    if (!speech.isListening) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") speech.stop();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [speech.isListening, speech]);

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
    if (speech.isListening) speech.stop();
    onSend(content.trim(), attachedFiles);
    setContent("");
    setAttachedFiles([]);
    lastTranscriptRef.current = "";
    speech.reset();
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

  const toggleVoice = () => {
    if (speech.isListening) {
      speech.stop();
    } else {
      lastTranscriptRef.current = "";
      speech.reset();
      speech.start();
    }
  };

  const canSend = (content.trim().length > 0 || attachedFiles.length > 0) && !disabled;

  return (
    <div
      className={cn(
        "flex flex-col w-full border bg-card shadow-sm rounded-2xl overflow-hidden focus-within:ring-1 focus-within:ring-primary/50 transition-all",
        speech.isListening ? "border-primary/60 ring-1 ring-primary/40" : "border-border/50"
      )}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
    >
      {/* Voice listening indicator */}
      {speech.isListening && (
        <div className="px-3 pt-2 pb-1 flex items-center gap-2 text-xs text-primary">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
          </span>
          Listening… <span className="text-muted-foreground">(press Esc or mic to stop)</span>
        </div>
      )}

      {/* Voice error */}
      {speech.error && !speech.isListening && (
        <div className="px-3 pt-2 pb-1 text-xs text-destructive">{speech.error}</div>
      )}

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
          placeholder={speech.isListening ? "Speak now…" : "Message RedGPT… (attach files, images, PDFs)"}
          className="min-h-[52px] md:min-h-[56px] max-h-[180px] w-full resize-none border-0 focus-visible:ring-0 bg-transparent py-3.5 pl-10 pr-24 text-sm md:text-base"
          rows={1}
          disabled={disabled}
        />

        <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
          {speech.isSupported && (
            <button
              onClick={toggleVoice}
              disabled={disabled}
              className={cn(
                "h-9 w-9 md:h-10 md:w-10 rounded-xl flex items-center justify-center transition-all",
                speech.isListening
                  ? "bg-primary/20 text-primary border border-primary/40 animate-pulse"
                  : "bg-secondary/60 text-muted-foreground hover:text-foreground hover:bg-secondary",
                disabled && "opacity-40 cursor-not-allowed"
              )}
              title={speech.isListening ? "Stop listening" : "Voice input"}
            >
              {speech.isListening ? <MicOff className="w-4 h-4 md:w-5 md:h-5" /> : <Mic className="w-4 h-4 md:w-5 md:h-5" />}
            </button>
          )}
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
});

export default ChatInput;
