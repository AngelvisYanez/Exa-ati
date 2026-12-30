"use client";

import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type ConfigTabId =
  | "general"
  | "clientes"
  | "notificaciones"
  | "integraciones"
  | "ia"
  | "desarrollo";

export type ConfigTabDef = {
  id: ConfigTabId;
  label: string;
  description: string;
  icon: LucideIcon;
  roles?: readonly string[];
};

type ConfigTabsNavProps = {
  tabs: ConfigTabDef[];
  activeTab: ConfigTabId;
};

export function configTabHref(tab: ConfigTabId) {
  return tab === "general" ? "/configuracion" : `/configuracion?tab=${tab}`;
}

export function ConfigTabsNav({ tabs, activeTab }: ConfigTabsNavProps) {
  const groups = [
    { label: "Empresa y preferencias", sections: tabs.filter(({ roles }) => !roles) },
    { label: "Administración", sections: tabs.filter(({ roles }) => roles) },
  ];

  return (
    <nav
      className="space-y-3 rounded-xl border border-brand-gray-200 bg-white p-2.5 shadow-2xs xl:sticky xl:top-20 xl:self-start"
      aria-label="Secciones de configuración"
    >
      {groups.filter(({ sections }) => sections.length > 0).map(({ label, sections }) => (
        <div key={label} className="space-y-1.5">
          <p className="px-2 text-xs font-semibold text-brand-gray-600">{label}</p>
          <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 xl:grid-cols-1">
            {sections.map(({ id, label: title, icon: Icon }) => {
              const current = activeTab === id;
              return (
                <li key={id} className="min-w-0">
                  <Link
                    href={configTabHref(id)}
                    scroll={false}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red xl:text-sm",
                      current
                        ? "border-brand-red/20 bg-brand-red-subtle font-semibold text-brand-red"
                        : "border-transparent text-brand-gray-700 hover:bg-brand-gray-50 hover:text-brand-gray-900",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1">{title}</span>
                    {current && <ChevronRight aria-hidden className="hidden size-4 shrink-0 xl:block" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
