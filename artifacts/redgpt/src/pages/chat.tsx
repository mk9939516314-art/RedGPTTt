import { useState } from "react";
import Sidebar from "@/components/chat/sidebar";
import ChatArea from "@/components/chat/chat-area";

export default function ChatPage() {
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background text-foreground">
      <Sidebar 
        activeConversationId={activeConversationId} 
        onSelectConversation={setActiveConversationId} 
      />
      <main className="flex-1 flex flex-col h-full min-w-0 bg-background/50 border-l border-border/40 shadow-[inset_1px_0_0_0_rgba(255,255,255,0.02)]">
        <ChatArea 
          activeConversationId={activeConversationId} 
          onConversationCreated={setActiveConversationId} 
        />
      </main>
    </div>
  );
}
