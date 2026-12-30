"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DashboardDialog({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const previousFocus = document.activeElement;
    element.showModal();
    heading.current?.focus();
    return () => {
      element.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[min(calc(100%-2rem),36rem)] overflow-y-auto overscroll-contain rounded-xl border border-brand-gray-200 bg-white p-4 text-brand-gray-900 shadow-lg backdrop:bg-brand-gray-900/40 sm:p-6">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h2 id={titleId} ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight focus:outline-none">{title}</h2>
        <Button type="button" variant="ghost" size="icon" className="size-10" aria-label="Cerrar" onClick={onClose}><X aria-hidden /></Button>
      </header>
      {children}
    </dialog>
  );
}
