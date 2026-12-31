"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CirclePlus, FileText, LayoutGrid, Menu, MessageSquare } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useSidebar } from "@/contexts/SidebarContext";

const navItems = [
  { href: "/panel", label: "Inicio", modules: ["dashboard"], icon: LayoutGrid },
  { href: "/documentos", label: "Documentos", modules: ["documentos", "comprobantes"], icon: FileText },
  { href: "/emitir", label: "Emitir", modules: ["emitir"], icon: CirclePlus },
  { href: "/asistente", label: "Asistente", modules: ["chat"], icon: MessageSquare },
];

const item =
  "flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-xs whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento";

export default function BottomNav() {
  const pathname = usePathname();
  const { hasModule } = useAuth();
  const { mobileOpen, setMobileOpen } = useSidebar();
  const visible = navItems.filter(({ modules }) => modules.some(hasModule));

  return (
    <nav aria-label="Accesos" className="safe-area-bottom fixed right-0 bottom-0 left-0 z-50 border-t border-border bg-card md:hidden">
      <div className="grid h-16 items-stretch px-1" style={{ gridTemplateColumns: `repeat(${visible.length + 1}, minmax(0, 1fr))` }}>
        {visible.map(({ href: defaultHref, label, icon: Icon }) => {
          const href = defaultHref === "/documentos" && !hasModule("documentos") ? "/comprobantes" : defaultHref;
          const active = pathname === href || pathname?.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              className={`${item} ${active ? "font-semibold text-acento" : "text-muted-foreground"}`}
              aria-current={active ? "page" : undefined}
            >
              <Icon aria-hidden className="size-[22px] shrink-0" strokeWidth={1.8} />
              <span className={active ? "tracking-tight" : ""}>{label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-expanded={mobileOpen}
          aria-label="Más opciones"
          className={`${item} cursor-pointer text-muted-foreground`}
        >
          <Menu aria-hidden className="size-[22px] shrink-0" strokeWidth={1.8} />
          Más
        </button>
      </div>
    </nav>
  );
}
