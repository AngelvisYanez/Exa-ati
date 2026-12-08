"use client";

import { useEffect, useState } from "react";
import Dialog from "@/components/ui/Dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Download, MonitorSmartphone, PlugZap, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "exa-ati:documentos-connector-guide:v1";

const STEPS = [
  {
    icon: Download,
    title: "Descarga el conector",
    body: "Pulsa «Descargar Conector SRI» (también está en la barra superior). Es un instalador para Windows.",
  },
  {
    icon: MonitorSmartphone,
    title: "Instálalo en este equipo",
    body: "Ejecuta Conector-SRI.exe, espera la instalación y abre el panel gráfico EXA-ATI.",
  },
  {
    icon: PlugZap,
    title: "Inicia sesión y enciéndelo",
    body: "Usa tu correo/RUC y contraseña de EXA-ATI. El conector se autoriza solo y apunta a producción.",
  },
  {
    icon: RefreshCw,
    title: "Sincroniza desde Documentos",
    body: "Con el conector encendido, filtra por fechas aquí. Los XML del SRI salen por tu Internet y llegan a Documentos.",
  },
] as const;

type Props = {
  /** Fuerza apertura (p. ej. desde un botón «Cómo conectar»). */
  forceOpen?: boolean;
  onForceHandled?: () => void;
};

export default function ConnectorGuideDialog({ forceOpen = false, onForceHandled }: Props) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const seen = localStorage.getItem(STORAGE_KEY) === "1";
      setOpen(!seen);
    } catch {
      setOpen(true);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (forceOpen) {
      setOpen(true);
      onForceHandled?.();
    }
  }, [forceOpen, onForceHandled]);

  const dismiss = (remember: boolean) => {
    if (remember) {
      try {
        localStorage.setItem(STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
    }
    setOpen(false);
  };

  if (!ready) return null;

  return (
    <Dialog
      open={open}
      onClose={() => dismiss(true)}
      title="Conecta el SRI desde tu PC"
      description="La primera vez en Documentos necesitas el conector de escritorio para traer los XML."
      size="md"
      closeOnOverlay={false}
    >
      <ol className="flex flex-col gap-3">
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          return (
            <li
              key={step.title}
              className="flex gap-3 rounded-xl border border-border bg-secondary/60 p-3"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-red-subtle text-brand-red">
                <Icon className="size-4" strokeWidth={2} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[12px] font-bold text-foreground">
                  <span className="text-muted-foreground font-semibold mr-1.5">{index + 1}.</span>
                  {step.title}
                </p>
                <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">{step.body}</p>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
        <a
          href="/api/sri/local-connector/download"
          download="Conector-SRI.exe"
          className={cn(buttonVariants({ variant: "default" }), "w-full sm:flex-1")}
          onClick={() => dismiss(true)}
        >
          <Download className="size-4" aria-hidden />
          Descargar Conector SRI
        </a>
        <Button
          type="button"
          variant="outline"
          className="w-full sm:w-auto"
          onClick={() => dismiss(true)}
        >
          Entendido
        </Button>
      </div>

      <p className="mt-3 text-[10.5px] leading-snug text-muted-foreground">
        Requisitos: Windows, Node.js 20+, Google Chrome y una cuenta EXA-ATI con empresa.
        Mantén el panel del conector abierto mientras sincronizas.
      </p>
    </Dialog>
  );
}
