"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Building2, LayoutGrid } from "lucide-react";
import type { SessionUser } from "@/lib/sriClient";
import { buttonVariants, Button } from "@/components/ui/button";
import DashboardDialog from "./DashboardDialog";
import { readDashboardPreference, writeDashboardPreference } from "./DashboardWidgets";
import { dashboardPlan } from "./dashboard-plan";

export default function DashboardTour({ user, hasModule, canManage, activeRuc, scope }: {
  user: SessionUser;
  hasModule: (code: string) => boolean;
  canManage: boolean;
  activeRuc: boolean;
  scope: string;
}) {
  const tourKey = `exa:dashboard:tour:v1:${scope}`;
  const [open, setOpen] = useState(() => readDashboardPreference(tourKey) !== "seen");
  const [index, setIndex] = useState(0);
  const launcher = useRef<HTMLButtonElement>(null);
  const { ati, name, links } = dashboardPlan(user, hasModule, canManage);
  const steps = [
    {
      title: activeRuc ? "Consulta tu empresa activa" : "Prepara tu empresa",
      icon: Building2,
      description: activeRuc
        ? "El nombre y el RUC del inicio indican qué empresa estás consultando. Usa el selector superior para cambiar de empresa y el selector de período para revisar otro mes."
        : canManage && hasModule("configuracion")
          ? "Vincula un RUC en Configuración para ver los comprobantes y las cifras de tu empresa."
          : "Pide a un administrador que te asigne un RUC. Cuando esté disponible, podrás consultar sus comprobantes y sus cifras desde Inicio.",
      action: !activeRuc && canManage && hasModule("configuracion") ? { href: "/configuracion", label: "Ir a Configuración" } : undefined,
    },
    ...(ati ? [{
      title: "Lo que incluye tu plan",
      icon: BookOpen,
      description: `Puedes emitir hasta ${ati.documentos} documentos al mes.`,
      detail: ati.whatsapp ? `Incluye ${ati.whatsapp} notificaciones por WhatsApp al mes, hasta ${ati.whatsappDiario} al día.` : "El plan no incluye notificaciones por WhatsApp.",
    }] : []),
    ...links.slice(0, 3).map((link) => ({
      title: link.label, icon: link.icon, description: link.guide,
      action: activeRuc ? { href: link.href, label: `Abrir ${link.label}` } : undefined,
    })),
    {
      title: "Organiza tu dashboard",
      icon: LayoutGrid,
      description: "Con «Personalizar widgets» eliges qué accesos y gráficos aparecen, los ordenas y cambias su ancho en escritorio."
        + (activeRuc ? "" : " Los widgets estarán disponibles al seleccionar una empresa."),
    },
  ];
  const step = steps[Math.min(index, steps.length - 1)];
  const last = index >= steps.length - 1;
  const Icon = step.icon;

  function finish(restoreFocus = true) {
    writeDashboardPreference(tourKey, "seen");
    setOpen(false);
    if (restoreFocus) requestAnimationFrame(() => launcher.current?.focus());
  }

  return (
    <>
      <Button ref={launcher} type="button" variant="outline" className="min-h-10" onClick={() => { setIndex(0); setOpen(true); }}>
        <BookOpen aria-hidden /> Ver guía
      </Button>
      {open && (
        <DashboardDialog title="Guía de inicio" onClose={() => finish()}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-brand-gray-700">
            {name && <span className="rounded-md bg-brand-red-subtle px-2 py-1 font-semibold text-brand-red">{name}</span>}
            <span className="tabular-nums">Paso {Math.min(index + 1, steps.length)} de {steps.length}</span>
          </div>
          <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-brand-gray-100" aria-hidden>
            <div className="h-full rounded-full bg-brand-red" style={{ width: `${(Math.min(index + 1, steps.length) / steps.length) * 100}%` }} />
          </div>
          <div className="rounded-lg border border-brand-gray-200 p-4" aria-live="polite" aria-atomic="true">
            <Icon aria-hidden className="mb-2 size-6 text-brand-red" />
            <h3 className="text-lg font-semibold">{step.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-brand-gray-700">{step.description}</p>
            {"detail" in step && <p className="mt-2 text-sm leading-relaxed text-brand-gray-700">{step.detail}</p>}
            {"action" in step && step.action && (
              <Link href={step.action.href} onClick={() => finish(false)} className={buttonVariants({ variant: "outline", className: "mt-4 min-h-10 whitespace-normal" })}>{step.action.label} <ArrowRight aria-hidden /></Link>
            )}
          </div>
          <footer className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" className="min-h-10" onClick={() => finish()}>Omitir guía</Button>
            <div className="ml-auto flex gap-2">
              {index > 0 && <Button type="button" variant="outline" className="min-h-10" onClick={() => setIndex((value) => value - 1)}>Anterior</Button>}
              <Button type="button" className="min-h-10" onClick={() => last ? finish() : setIndex((value) => value + 1)}>{last ? "Finalizar" : "Siguiente"}</Button>
            </div>
          </footer>
        </DashboardDialog>
      )}
    </>
  );
}
