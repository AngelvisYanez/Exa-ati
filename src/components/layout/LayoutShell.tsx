"use client";

import Sidebar from "@/components/layout/Sidebar";
import BottomNav from "@/components/layout/BottomNav";
import SubscriptionGate from "@/components/billing/SubscriptionGate";
import { useAplicarTema } from "@/lib/preferencias-ui";
import { FloatingAssistant } from "@/components/assistant/FloatingAssistant";

export default function LayoutShell({ children }: { children: React.ReactNode }) {
  useAplicarTema();
  return (
    <div className="min-h-dvh flex text-brand-gray-800 bg-brand-gray-50">
      <Sidebar />
      <div
        id="main-content"
        className="flex-1 min-w-0 flex flex-col min-h-dvh pb-16 transition-[padding] duration-200 ease-out motion-reduce:transition-none md:pb-0 md:pl-(--sidebar-w)"
      >
        <SubscriptionGate />
        {children}
      </div>
      <BottomNav />
      <FloatingAssistant />
    </div>
  );
}
