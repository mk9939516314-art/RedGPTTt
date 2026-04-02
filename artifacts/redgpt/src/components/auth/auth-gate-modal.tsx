import { useLocation } from "wouter";
import { X, Sparkles, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";

interface AuthGateModalProps {
  onClose: () => void;
}

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

export default function AuthGateModal({ onClose }: AuthGateModalProps) {
  const [, setLocation] = useLocation();

  const handleSignIn = () => {
    setLocation("/sign-in");
    onClose();
  };

  const handleSignUp = () => {
    setLocation("/sign-up");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="relative bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl w-full max-w-md p-6 animate-in fade-in zoom-in-95 duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-md text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center gap-4 pb-2">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center shadow-[0_0_30px_rgba(220,38,38,0.2)] p-2">
            <img src={`${basePath}/logo.png`} alt="RedGPT" className="w-full h-full rounded-xl object-cover" />
          </div>

          <div>
            <h2 className="text-xl font-bold text-white mb-1">You've used your free messages</h2>
            <p className="text-sm text-zinc-400 max-w-xs">
              Sign in or create a free account to keep chatting with RedGPT — no limits.
            </p>
          </div>

          <div className="w-full flex flex-col gap-2 pt-2">
            <Button
              onClick={handleSignUp}
              className="w-full h-11 bg-primary hover:bg-primary/90 text-white font-semibold rounded-xl text-sm"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              Create free account
            </Button>
            <Button
              onClick={handleSignIn}
              variant="outline"
              className="w-full h-11 border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-white font-medium rounded-xl text-sm"
            >
              <MessageSquare className="w-4 h-4 mr-2" />
              Sign in to continue
            </Button>
          </div>

          <p className="text-xs text-zinc-600">
            Free • No credit card required
          </p>
        </div>
      </div>
    </div>
  );
}
