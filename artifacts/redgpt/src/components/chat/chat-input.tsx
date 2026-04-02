import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ArrowUpIcon } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";

interface ChatInputProps {
  onSend: (content: string) => void;
  disabled?: boolean;
}

export default function ChatInput({ onSend, disabled }: ChatInputProps) {
  const [content, setContent] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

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

  const handleSend = () => {
    if (content.trim() && !disabled) {
      onSend(content.trim());
      setContent("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="relative flex items-end w-full border border-border/50 bg-card shadow-sm rounded-2xl overflow-hidden focus-within:ring-1 focus-within:ring-primary/50 transition-all">
      <Textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Message RedGPT..."
        className="min-h-[52px] md:min-h-[56px] max-h-[180px] w-full resize-none border-0 focus-visible:ring-0 bg-transparent py-3.5 pl-4 pr-14 text-sm md:text-base"
        rows={1}
        disabled={disabled}
      />
      <div className="absolute right-2 bottom-2">
        <Button
          size="icon"
          onClick={handleSend}
          disabled={!content.trim() || disabled}
          className="h-9 w-9 md:h-10 md:w-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-all disabled:opacity-40 disabled:bg-muted disabled:text-muted-foreground"
        >
          <ArrowUpIcon className="w-4 h-4 md:w-5 md:h-5" />
        </Button>
      </div>
    </div>
  );
}
