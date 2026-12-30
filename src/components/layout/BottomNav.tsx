"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, FileText, MessageSquare, Bell, Settings } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

const navItems = [
  { href: "/panel", label: "Dashboard", modules: ["dashboard"], icon: LayoutGrid },
  { href: "/documentos", label: "Documentos", modules: ["documentos", "comprobantes"], icon: FileText },
  { href: "/asistente", label: "Asistente", modules: ["chat"], icon: MessageSquare },
  { href: "/notificaciones", label: "Notificaciones", compactLabel: "Avisos", modules: ["notificaciones"], icon: Bell },
  { href: "/configuracion", label: "Ajustes", modules: ["configuracion"], icon: Settings },
];

export default function BottomNav() {
  const pathname = usePathname();
  const { hasModule } = useAuth();
  const visible = navItems.filter(({ modules }) => modules.some(hasModule));

  const isActive = (href: string) => {
    if (href === "/panel") return pathname === "/panel" || pathname === "/";
    return pathname?.startsWith(href);
  };

  if (!visible.length) return null;

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-card/95 backdrop-blur-sm border-t border-border safe-area-bottom">
      <div className="grid h-14 items-stretch px-1" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}>
        {visible.map(({ href: defaultHref, label, compactLabel, icon: Icon }) => {
          const href = defaultHref === "/documentos" && !hasModule("documentos") ? "/comprobantes" : defaultHref;
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-red ${
                active
                  ? "text-brand-red"
                  : "text-muted-foreground hover:text-foreground"
              }`}
              aria-label={label}
              aria-current={active ? "page" : undefined}
            >
              <span className={`shrink-0 flex items-center justify-center size-7 rounded-md ${active ? "bg-brand-red-subtle" : ""}`}>
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.8} />
              </span>
              <span className={`max-w-full truncate text-[9px] leading-tight min-[360px]:text-[10px] ${
                active ? "font-bold" : "font-medium"
              }`}>
                {compactLabel ? (
                  <>
                    <span className="min-[360px]:hidden">{compactLabel}</span>
                    <span className="hidden min-[360px]:inline">{label}</span>
                  </>
                ) : label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
