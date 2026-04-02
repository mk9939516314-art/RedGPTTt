import { useState, useRef, useCallback } from "react";
import { useUser } from "@clerk/react";
import { useLocation } from "wouter";
import { Wand2, Download, Upload, RefreshCw, Sliders, Sparkles, Image, ChevronDown, ChevronUp, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import AuthGateModal from "@/components/auth/auth-gate-modal";
import { useGuestMessageCount } from "@/hooks/useGuestMessageCount";

const STYLES = [
  { id: "photorealistic", label: "Realistic", emoji: "📷" },
  { id: "digital-art", label: "Digital Art", emoji: "🎨" },
  { id: "anime", label: "Anime", emoji: "⛩️" },
  { id: "oil-painting", label: "Oil Painting", emoji: "🖼️" },
  { id: "watercolor", label: "Watercolor", emoji: "💧" },
  { id: "3d-render", label: "3D Render", emoji: "🔮" },
  { id: "sketch", label: "Sketch", emoji: "✏️" },
  { id: "pixel-art", label: "Pixel Art", emoji: "👾" },
];

const SIZES = [
  { id: "1024x1024", label: "Square", icon: "⬜" },
  { id: "1792x1024", label: "Landscape", icon: "▬" },
  { id: "1024x1792", label: "Portrait", icon: "▮" },
];

const FILTERS = [
  { id: "none", label: "Original", css: "" },
  { id: "grayscale", label: "B&W", css: "grayscale(100%)" },
  { id: "sepia", label: "Sepia", css: "sepia(80%)" },
  { id: "vivid", label: "Vivid", css: "saturate(180%) contrast(110%)" },
  { id: "cool", label: "Cool", css: "hue-rotate(30deg) saturate(120%)" },
  { id: "warm", label: "Warm", css: "sepia(30%) saturate(140%) hue-rotate(-10deg)" },
  { id: "vintage", label: "Vintage", css: "sepia(50%) contrast(85%) brightness(90%) saturate(80%)" },
  { id: "dramatic", label: "Dramatic", css: "contrast(130%) brightness(90%) saturate(120%)" },
];

interface EditState {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  filter: string;
}

const defaultEdit: EditState = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  filter: "none",
};

export default function ImageGeneratorPage() {
  const [, setLocation] = useLocation();
  const { isSignedIn } = useUser();
  const { hasReachedLimit, increment } = useGuestMessageCount();
  const [showAuthGate, setShowAuthGate] = useState(false);

  const [prompt, setPrompt] = useState("");
  const [selectedStyle, setSelectedStyle] = useState("photorealistic");
  const [selectedSize, setSelectedSize] = useState("1024x1024");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [revisedPrompt, setRevisedPrompt] = useState("");
  const [error, setError] = useState("");

  const [editState, setEditState] = useState<EditState>(defaultEdit);
  const [showEditor, setShowEditor] = useState(false);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const activeImage = uploadedImage || generatedImage;

  const getCssFilter = useCallback(() => {
    const filterBase = FILTERS.find(f => f.id === editState.filter)?.css || "";
    const adjustments = [
      `brightness(${editState.brightness}%)`,
      `contrast(${editState.contrast}%)`,
      `saturate(${editState.saturation}%)`,
      `blur(${editState.blur}px)`,
    ].join(" ");
    return filterBase ? `${filterBase} ${adjustments}` : adjustments;
  }, [editState]);

  const handleGenerate = async () => {
    if (!prompt.trim()) return;

    if (!isSignedIn && hasReachedLimit) {
      setShowAuthGate(true);
      return;
    }

    setIsGenerating(true);
    setError("");
    setUploadedImage(null);
    setEditState(defaultEdit);
    setShowEditor(false);

    if (!isSignedIn) increment();

    try {
      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, style: selectedStyle, size: selectedSize }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");

      setGeneratedImage(data.url);
      setRevisedPrompt(data.revisedPrompt);
      setShowEditor(true);
    } catch (err: any) {
      setError(err.message || "Something went wrong. Try again.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setUploadedImage(ev.target?.result as string);
      setGeneratedImage(null);
      setEditState(defaultEdit);
      setShowEditor(true);
    };
    reader.readAsDataURL(file);
  };

  const handleDownload = () => {
    if (!activeImage || !imageRef.current) return;

    const canvas = document.createElement("canvas");
    const img = imageRef.current;
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.filter = getCssFilter();
    ctx.drawImage(img, 0, 0);

    const link = document.createElement("a");
    link.download = `redgpt-image-${Date.now()}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const handleReset = () => {
    setEditState(defaultEdit);
  };

  const updateEdit = (key: keyof EditState, value: number | string) => {
    setEditState(prev => ({ ...prev, [key]: value }));
  };

  const sliders = [
    { key: "brightness" as const, label: "Brightness", min: 0, max: 200, step: 1 },
    { key: "contrast" as const, label: "Contrast", min: 0, max: 200, step: 1 },
    { key: "saturation" as const, label: "Saturation", min: 0, max: 300, step: 1 },
    { key: "blur" as const, label: "Blur", min: 0, max: 10, step: 0.1 },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {showAuthGate && <AuthGateModal onClose={() => setShowAuthGate(false)} />}

      {/* Top bar */}
      <div className="shrink-0 border-b border-border/30 px-4 py-3 flex items-center gap-3 bg-background/95 sticky top-0 z-10">
        <button
          onClick={() => setLocation("/")}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <img src="/logo.png" alt="RedGPT" className="w-6 h-6 rounded-md object-cover" />
        <span className="font-bold text-base tracking-tight">Image Studio</span>
        <span className="text-xs text-muted-foreground bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">
          AI Powered
        </span>
      </div>

      <div className="flex-1 max-w-6xl mx-auto w-full px-4 py-6 md:px-8 md:py-8 flex flex-col gap-6">

        {/* Prompt section */}
        <div className="bg-card border border-border/40 rounded-2xl p-4 md:p-6 shadow-sm">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            Describe your image
          </h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="A futuristic city at sunset with flying cars, neon lights reflecting on wet streets..."
              className="min-h-[80px] max-h-[140px] resize-none bg-background border-border/50 text-sm md:text-base focus-visible:ring-primary/50 flex-1"
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.ctrlKey) handleGenerate();
              }}
            />
            <Button
              onClick={handleGenerate}
              disabled={!prompt.trim() || isGenerating}
              className="h-auto sm:w-32 bg-primary hover:bg-primary/90 text-white font-semibold rounded-xl disabled:opacity-40 flex-shrink-0 gap-2"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span className="hidden sm:inline">Generating</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span className="hidden sm:inline">Generate</span>
                </>
              )}
            </Button>
          </div>

          {error && (
            <p className="text-sm text-red-400 mt-2 bg-red-500/10 rounded-lg px-3 py-2">{error}</p>
          )}

          {/* Style selector */}
          <div className="mt-4">
            <p className="text-xs font-medium text-muted-foreground mb-2">Style</p>
            <div className="flex flex-wrap gap-2">
              {STYLES.map((style) => (
                <button
                  key={style.id}
                  onClick={() => setSelectedStyle(style.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                    selectedStyle === style.id
                      ? "bg-primary/15 border-primary/40 text-primary"
                      : "bg-background border-border/40 text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  <span>{style.emoji}</span>
                  <span>{style.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Size selector */}
          <div className="mt-3">
            <p className="text-xs font-medium text-muted-foreground mb-2">Size</p>
            <div className="flex gap-2">
              {SIZES.map((size) => (
                <button
                  key={size.id}
                  onClick={() => setSelectedSize(size.id)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all",
                    selectedSize === size.id
                      ? "bg-primary/15 border-primary/40 text-primary"
                      : "bg-background border-border/40 text-muted-foreground hover:border-border hover:text-foreground"
                  )}
                >
                  <span>{size.icon}</span>
                  <span>{size.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Image result area */}
        <div className="flex flex-col lg:flex-row gap-6">

          {/* Image display */}
          <div className="flex-1">
            {isGenerating ? (
              <div className="bg-card border border-border/40 rounded-2xl aspect-square max-h-[500px] flex flex-col items-center justify-center gap-4">
                <div className="relative w-16 h-16">
                  <div className="absolute inset-0 rounded-full border-2 border-primary/20 animate-ping" />
                  <div className="absolute inset-2 rounded-full border-2 border-primary/40 animate-spin" />
                  <div className="absolute inset-4 rounded-full bg-primary/20 animate-pulse" />
                </div>
                <p className="text-sm text-muted-foreground animate-pulse">Creating your image...</p>
              </div>
            ) : activeImage ? (
              <div className="bg-card border border-border/40 rounded-2xl overflow-hidden shadow-lg">
                <div className="relative">
                  <img
                    ref={imageRef}
                    src={activeImage}
                    alt="Generated"
                    className="w-full object-contain max-h-[500px]"
                    style={{ filter: getCssFilter() }}
                    crossOrigin="anonymous"
                  />
                  <div className="absolute top-3 right-3 flex gap-2">
                    <button
                      onClick={handleDownload}
                      className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm transition-colors"
                      title="Download"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setShowEditor(!showEditor)}
                      className="p-2 rounded-lg bg-black/60 hover:bg-black/80 text-white backdrop-blur-sm transition-colors"
                      title="Edit"
                    >
                      <Sliders className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                {revisedPrompt && !uploadedImage && (
                  <div className="px-4 py-2 border-t border-border/30">
                    <p className="text-[11px] text-muted-foreground/60 leading-relaxed line-clamp-2">
                      {revisedPrompt}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-card border border-border/40 border-dashed rounded-2xl aspect-square max-h-[500px] flex flex-col items-center justify-center gap-4 text-center px-8">
                <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center">
                  <Image className="w-8 h-8 text-primary/50" />
                </div>
                <div>
                  <p className="text-base font-medium text-muted-foreground">Your image will appear here</p>
                  <p className="text-sm text-muted-foreground/50 mt-1">
                    Describe what you want above, or upload an image to edit
                  </p>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-border/50 text-sm text-muted-foreground hover:text-foreground hover:border-border transition-colors bg-background"
                >
                  <Upload className="w-4 h-4" />
                  Upload image to edit
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
              </div>
            )}

            {/* Upload button when image exists */}
            {activeImage && !isGenerating && (
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border/40 text-xs text-muted-foreground hover:text-foreground hover:border-border transition-colors bg-card"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload image
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
                {activeImage && (
                  <button
                    onClick={handleDownload}
                    className="flex items-center gap-2 px-3 py-2 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary hover:bg-primary/20 transition-colors font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Editor panel */}
          {activeImage && (
            <div className="lg:w-72 shrink-0">
              <div className="bg-card border border-border/40 rounded-2xl overflow-hidden">
                <button
                  onClick={() => setShowEditor(!showEditor)}
                  className="w-full flex items-center justify-between p-4 hover:bg-accent/50 transition-colors"
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <Sliders className="w-4 h-4 text-primary" />
                    Image Editor
                  </div>
                  {showEditor ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </button>

                {showEditor && (
                  <div className="px-4 pb-4 space-y-5">
                    {/* Filters */}
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-2 uppercase tracking-wider">Filters</p>
                      <div className="grid grid-cols-4 gap-1.5">
                        {FILTERS.map((f) => (
                          <button
                            key={f.id}
                            onClick={() => updateEdit("filter", f.id)}
                            className={cn(
                              "flex flex-col items-center gap-1 p-2 rounded-lg border text-[10px] font-medium transition-all",
                              editState.filter === f.id
                                ? "border-primary/50 bg-primary/10 text-primary"
                                : "border-border/30 bg-background text-muted-foreground hover:border-border"
                            )}
                          >
                            <div
                              className="w-8 h-8 rounded bg-gradient-to-br from-zinc-700 to-zinc-900"
                              style={{ filter: f.css || "none" }}
                            />
                            {f.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Sliders */}
                    <div>
                      <p className="text-xs font-medium text-muted-foreground mb-3 uppercase tracking-wider">Adjustments</p>
                      <div className="space-y-3">
                        {sliders.map(({ key, label, min, max, step }) => (
                          <div key={key}>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs text-muted-foreground">{label}</span>
                              <span className="text-xs font-mono text-primary">{editState[key]}</span>
                            </div>
                            <input
                              type="range"
                              min={min}
                              max={max}
                              step={step}
                              value={editState[key]}
                              onChange={(e) => updateEdit(key, parseFloat(e.target.value))}
                              className="w-full h-1.5 appearance-none rounded-full bg-zinc-800 accent-primary cursor-pointer"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 pt-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleReset}
                        className="flex-1 text-xs border-border/50 bg-background hover:bg-accent"
                      >
                        <RefreshCw className="w-3 h-3 mr-1.5" />
                        Reset
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleDownload}
                        className="flex-1 text-xs bg-primary hover:bg-primary/90 text-white"
                      >
                        <Download className="w-3 h-3 mr-1.5" />
                        Save
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Quick tips */}
              {!showEditor && (
                <div className="mt-3 p-3 bg-primary/5 border border-primary/10 rounded-xl">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    <span className="text-primary font-medium">Tip:</span> Use Ctrl+Enter to quickly generate. Upload any image to apply filters and adjustments.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
