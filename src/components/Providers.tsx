"use client";

import { type ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { SidebarProvider } from "@/contexts/SidebarContext";
import { AssistantProvider } from "@/components/assistant/AssistantProvider";

export default function Providers({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <AuthProvider>
        <AssistantProvider>{children}</AssistantProvider>
        <Toaster richColors position="bottom-right" />
      </AuthProvider>
    </SidebarProvider>
  );
}
