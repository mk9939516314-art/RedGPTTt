import { useState, useCallback, useRef, useEffect } from "react";

// --- Speech-to-text ---
export function useSpeechRecognition() {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);

  const isSupported = typeof window !== "undefined" &&
    !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const start = useCallback(() => {
    if (!isSupported) {
      setError("Speech recognition not supported in this browser");
      return;
    }
    try {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SR();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || "en-US";

      recognition.onresult = (event: any) => {
        let finalTranscript = "";
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += t;
          else interim += t;
        }
        setTranscript((prev) => prev + finalTranscript);
        if (interim) setTranscript((prev) => prev + ""); // trigger re-render hint
      };

      recognition.onerror = (e: any) => {
        setError(e.error || "Speech recognition error");
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
      setIsListening(true);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Failed to start speech recognition");
      setIsListening(false);
    }
  }, [isSupported]);

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
    }
    setIsListening(false);
  }, []);

  const reset = useCallback(() => setTranscript(""), []);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
    };
  }, []);

  return { isListening, transcript, error, start, stop, reset, isSupported };
}

// --- Text-to-speech ---
export function useSpeechSynthesis() {
  const [speaking, setSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<number | null>(null);

  const isSupported = typeof window !== "undefined" && "speechSynthesis" in window;

  const speak = useCallback((text: string, messageId?: number) => {
    if (!isSupported || !text.trim()) return;
    window.speechSynthesis.cancel();
    // Strip markdown for cleaner audio
    const clean = text
      .replace(/```[\s\S]*?```/g, " (code block omitted) ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/[*_#>~`]/g, "")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\n+/g, ". ")
      .trim();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = 1.0;
    utter.pitch = 1.0;
    utter.onstart = () => {
      setSpeaking(true);
      if (messageId !== undefined) setSpeakingMessageId(messageId);
    };
    utter.onend = () => {
      setSpeaking(false);
      setSpeakingMessageId(null);
    };
    utter.onerror = () => {
      setSpeaking(false);
      setSpeakingMessageId(null);
    };
    window.speechSynthesis.speak(utter);
  }, [isSupported]);

  const stop = useCallback(() => {
    if (!isSupported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setSpeakingMessageId(null);
  }, [isSupported]);

  useEffect(() => () => {
    if (isSupported) window.speechSynthesis.cancel();
  }, [isSupported]);

  return { speaking, speakingMessageId, speak, stop, isSupported };
}
