"use client";

import { useEffect, useId, useRef } from 'react';
import { Bot } from 'lucide-react';
import { AssistantSurface } from './AssistantSurface';
import { useAssistant } from './AssistantProvider';

export function FloatingAssistant({ publicHome = false }: { publicHome?: boolean }) {
  const { open, setOpen, pathname } = useAssistant();
  const show = publicHome ? pathname === '/' : pathname !== '/asistente';
  // En la venta taparía el total de «Cobrar»; el acceso está en su cabecera.
  const conBoton = pathname !== '/punto-de-venta';
  const dialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!show || !open || !dialog.current) return;
    const panel = dialog.current;
    const button = launcher.current;
    panel.showModal();
    return () => {
      panel.close();
      button?.focus();
    };
  }, [open, show]);

  if (!show) return null;
  return (
    <>
      {/* Con barra superior, el acceso es «Preguntar a la IA»; el botón flotante queda para las pantallas sin ella. */}
      {conBoton && <button ref={launcher} type="button" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(true)}
        className={`fixed right-4 z-[75] inline-flex min-h-12 items-center gap-2 rounded-full bg-brand-red px-4 text-sm font-semibold text-white shadow-lg outline-none hover:bg-brand-red-bright focus-visible:ring-2 focus-visible:ring-brand-red focus-visible:ring-offset-2 md:right-6 md:bottom-6 ${publicHome ? 'bottom-[max(1rem,env(safe-area-inset-bottom))]' : 'bottom-[calc(5rem+env(safe-area-inset-bottom))] [body:has([data-topbar])_&]:hidden'}`}>
        <Bot aria-hidden="true" className="size-5" /> Asistente IA
      </button>}
      {open && (
        <dialog ref={dialog} id={id} aria-label="Asistente EXA-ATI" onCancel={(event) => { event.preventDefault(); setOpen(false); }}
          className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden border-0 bg-card p-0 shadow-2xl backdrop:bg-black/25 md:inset-y-4 md:right-4 md:left-auto md:h-[calc(100dvh-2rem)] md:w-[min(31rem,calc(100vw-2rem))] md:rounded-2xl md:border md:border-border">
          <AssistantSurface onClose={() => setOpen(false)} />
        </dialog>
      )}
    </>
  );
}
