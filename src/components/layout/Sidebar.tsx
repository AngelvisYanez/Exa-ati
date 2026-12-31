"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useSidebar } from "@/contexts/SidebarContext";
import BrandLogo from "@/components/brand/BrandLogo";
import {
  Banknote,
  ClipboardList,
  LayoutGrid,
  FileText,
  ScrollText,
  MessageSquare,
  ShieldCheck,
  PlusCircle,
  FileBadge,
  Receipt,
  Bell,
  Settings,
  ChevronDown,
  LogOut,
  Building2,
  Truck,
  ShoppingCart,
  Calculator,
  Store,
  Package,
  Shield,
  Users,
  Landmark,
  HandCoins,
  Wallet,
  CreditCard,
  Contact,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";

type NavLeaf = {
  href: string;
  label: string;
  module?: string;
  roles?: string[];
};

type NavEntry =
  | ({ kind: "link"; icon: React.ReactNode } & NavLeaf)
  | {
      kind: "tree";
      label: string;
      icon: React.ReactNode;
      children: NavLeaf[];
    };

type NavGroup = {
  group: string;
  items: NavEntry[];
};

const navGroups: NavGroup[] = [
  {
    group: "",
    items: [
      {
        kind: "link",
        href: "/panel",
        label: "Inicio",
        module: "dashboard",
        icon: <LayoutGrid className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/documentos",
        label: "Documentos",
        module: "documentos",
        icon: <FileText className="size-[18px]" strokeWidth={1.8} />,
      },
    ],
  },
  {
    group: "Emisión",
    items: [
      {
        kind: "link",
        href: "/emitir",
        label: "Emitir",
        module: "emitir",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <PlusCircle className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/cotizaciones",
        label: "Cotizaciones",
        module: "emitir",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <ClipboardList className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/autorizaciones",
        label: "Autorizaciones",
        module: "emitir",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <FileBadge className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/punto-de-venta",
        label: "Punto de venta",
        module: "pos",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <ShoppingCart className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/comercio",
        label: "eCommerce",
        module: "ecommerce",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Store className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/guias-remision",
        label: "Guías de remisión",
        module: "guias-remision",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Truck className="size-[18px]" strokeWidth={1.8} />,
      },
    ],
  },
  {
    group: "Finanzas",
    items: [
      {
        kind: "link",
        href: "/cuentas-por-cobrar",
        label: "Cuentas por cobrar",
        module: "cuentas-por-cobrar",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <HandCoins className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/cuentas-por-pagar",
        label: "Cuentas por pagar",
        module: "cuentas-por-pagar",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Wallet className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/gastos",
        label: "Gastos",
        module: "cuentas-por-pagar",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Banknote className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/contactos",
        label: "Contactos",
        module: "contactos",
        icon: <Building2 className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/inventario",
        label: "Inventario",
        module: "inventario",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Package className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/transportistas",
        label: "Transportistas",
        module: "transportistas",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Contact className="size-[18px]" strokeWidth={1.8} />,
      },
    ],
  },
  {
    group: "Impuestos y contabilidad",
    items: [
      {
        kind: "link",
        href: "/control-tributario",
        label: "Control tributario",
        module: "control-tributario",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <Landmark className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "tree",
        label: "Declaraciones",
        icon: <ScrollText className="size-[18px]" strokeWidth={1.8} />,
        children: [
          {
            href: "/declaraciones",
            label: "Resumen",
            module: "declaraciones",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/declaraciones/reportes",
            label: "Formularios 103/104",
            module: "declaraciones",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/declaraciones/ats",
            label: "ATS",
            module: "declaraciones",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/declaraciones/presentar",
            label: "Presentar al SRI",
            module: "declaraciones",
            roles: ["SUPERADMIN", "ADMIN"],
          },
        ],
      },
      {
        kind: "link",
        href: "/comprobantes",
        label: "Declaraciones presentadas",
        module: "comprobantes",
        icon: <Receipt className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "tree",
        label: "Contabilidad",
        icon: <Calculator className="size-[18px]" strokeWidth={1.8} />,
        children: [
          {
            href: "/contabilidad",
            label: "Resumen",
            module: "contabilidad",
          },
          {
            href: "/contabilidad/diario",
            label: "Diario",
            module: "contabilidad",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/contabilidad/balance",
            label: "Balance",
            module: "contabilidad",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/contabilidad/plan-cuentas",
            label: "Plan de cuentas",
            module: "contabilidad",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/contabilidad/impuestos",
            label: "Impuestos",
            module: "contabilidad",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/contabilidad/posiciones-fiscales",
            label: "Posiciones fiscales",
            module: "contabilidad",
            roles: ["SUPERADMIN", "ADMIN"],
          },
        ],
      },
      {
        kind: "tree",
        label: "Nómina",
        icon: <Users className="size-[18px]" strokeWidth={1.8} />,
        children: [
          {
            href: "/nomina/empleados",
            label: "Empleados",
            module: "nomina",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/nomina/roles",
            label: "Roles de pago",
            module: "nomina",
            roles: ["SUPERADMIN", "ADMIN"],
          },
          {
            href: "/nomina/formulario-107",
            label: "Formulario 107",
            module: "nomina",
            roles: ["SUPERADMIN", "ADMIN"],
          },
        ],
      },
    ],
  },
  {
    group: "",
    items: [
      {
        kind: "link",
        href: "/asistente",
        label: "Asistente IA",
        module: "chat",
        icon: <MessageSquare className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/auditoria",
        label: "Auditoría IA",
        module: "auditoria-ia",
        roles: ["SUPERADMIN", "ADMIN"],
        icon: <ShieldCheck className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/notificaciones",
        label: "Notificaciones",
        module: "notificaciones",
        icon: <Bell className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "link",
        href: "/suscripcion",
        label: "Planes",
        module: "configuracion",
        icon: <CreditCard className="size-[18px]" strokeWidth={1.8} />,
      },
      {
        kind: "tree",
        label: "Administración",
        icon: <Shield className="size-[18px]" strokeWidth={1.8} />,
        children: [
          {
            href: "/administracion",
            label: "Resumen",
            module: "admin",
            roles: ["ADMIN", "SUPERADMIN"],
          },
          {
            href: "/administracion/usuarios",
            label: "Usuarios",
            module: "admin",
            roles: ["ADMIN", "SUPERADMIN"],
          },
          {
            href: "/administracion/roles",
            label: "Roles",
            module: "admin.roles",
            roles: ["ADMIN", "SUPERADMIN"],
          },
          {
            href: "/administracion/planes",
            label: "Planes",
            module: "admin.planes",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/metodos-pago",
            label: "Métodos de pago",
            module: "admin.metodos-pago",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/metodos-pago/pagos-en-revision",
            label: "Pagos en revisión",
            module: "admin.metodos-pago",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/demos",
            label: "Demos",
            module: "admin",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/emails",
            label: "Emails",
            module: "admin.emails",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/ride-diseno",
            label: "Diseño RIDE",
            module: "admin.ride",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/empresas",
            label: "Empresas",
            module: "admin.empresas",
            roles: ["SUPERADMIN"],
          },
          {
            href: "/administracion/auditoria",
            label: "Auditoría",
            module: "admin",
            roles: ["ADMIN", "SUPERADMIN"],
          },
          {
            href: "/administracion/pruebas",
            label: "Pruebas de diagnóstico",
            module: "admin",
            roles: ["ADMIN", "SUPERADMIN"],
          },
        ],
      },
      {
        kind: "link",
        href: "/configuracion",
        label: "Configuración",
        module: "configuracion",
        icon: <Settings className="size-[18px]" strokeWidth={1.8} />,
      },
    ],
  },
];

type AuthUser = {
  rol: string;
  modulos?: string[] | null;
} | null;

function isAllowed(
  user: AuthUser,
  item: { module?: string; roles?: string[] }
): boolean {
  if (!user) return false;
  if (user.rol === "SUPERADMIN") return true;

  // Preferencia: módulos del rol (RBAC)
  if (user.modulos && user.modulos.length > 0) {
    if (!item.module) return true;
    return user.modulos.includes(item.module);
  }

  // Fallback legacy (antes de migrar tablas)
  if (!item.roles) return true;
  return item.roles.includes(user.rol);
}

function isRouteActive(
  pathname: string | null,
  href: string,
  siblings: string[]
): boolean {
  if (!pathname) return false;
  if (pathname === href) return true;
  if (href === "/" || !pathname.startsWith(href)) return false;
  // No marcar la página índice como activa si un hermano más profundo coincide
  const hasDeeperMatch = siblings.some(
    (o) => o !== href && o.startsWith(`${href}/`) && pathname.startsWith(o)
  );
  return !hasDeeperMatch;
}

const itemBase =
  "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors duration-150 md:min-h-9 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento encogido:justify-center encogido:px-0";
const itemInactivo = "text-sidebar-foreground hover:bg-sidebar-accent";
const itemActivo = "bg-activo font-semibold text-acento";

/** Encogido solo aplica en escritorio: en móvil el cajón muestra siempre las etiquetas. */
const enEscritorio = () => window.matchMedia("(width >= 48rem)").matches;

function SidebarTree({
  node,
  pathname,
  collapsed,
  onNavigate,
}: {
  node: { label: string; icon: React.ReactNode; children: NavLeaf[] };
  pathname: string | null;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const childHrefs = node.children.map((c) => c.href);
  const containsActive = node.children.some((c) =>
    isRouteActive(pathname, c.href, childHrefs)
  );
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const [wasActive, setWasActive] = useState(containsActive);
  const [flyout, setFlyout] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // Al entrar a un módulo se resetea el override para auto-expandirlo
  if (wasActive !== containsActive) {
    setWasActive(containsActive);
    if (containsActive) setOpenOverride(null);
  }
  const open = openOverride ?? containsActive;

  useEffect(() => {
    if (!flyout) return;
    panel.current?.querySelector("a")?.focus({ preventScroll: true });
    const cerrar = () => setFlyout(null);
    const fuera = (e: Event) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) cerrar();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      cerrar();
      button.current?.focus();
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("focusin", fuera);
    document.addEventListener("scroll", fuera, true);
    document.addEventListener("keydown", tecla);
    window.addEventListener("resize", cerrar);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("focusin", fuera);
      document.removeEventListener("scroll", fuera, true);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("resize", cerrar);
    };
  }, [flyout]);

  function toggle() {
    if (!collapsed || !enEscritorio()) {
      setOpenOverride(!open);
      return;
    }
    if (flyout || !button.current) {
      setFlyout(null);
      return;
    }
    const { top, bottom } = button.current.getBoundingClientRect();
    const left = (button.current.closest("aside") ?? button.current).getBoundingClientRect().right + 8;
    // Se abre hacia el lado con más espacio para no salirse de la pantalla.
    setFlyout(top < window.innerHeight / 2
      ? { left, top }
      : { left, bottom: window.innerHeight - bottom });
  }

  const links = (className: string, onClick: () => void) =>
    node.children.map((leaf) => {
      const active = isRouteActive(pathname, leaf.href, childHrefs);
      return (
        <Link
          key={leaf.href}
          href={leaf.href}
          onClick={onClick}
          aria-current={active ? "page" : undefined}
          className={`flex items-center rounded-lg px-2.5 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento ${className} ${active ? itemActivo : itemInactivo}`}
        >
          {leaf.label}
        </Link>
      );
    });

  return (
    <div className="flex flex-col">
      <button
        ref={button}
        type="button"
        onClick={toggle}
        title={collapsed ? node.label : undefined}
        aria-label={node.label}
        aria-expanded={collapsed ? Boolean(flyout) : open}
        aria-controls={flyout ? panelId : undefined}
        className={`${itemBase} cursor-pointer hover:bg-sidebar-accent ${containsActive ? "font-semibold text-acento encogido:bg-activo" : "text-sidebar-foreground"}`}
      >
        <span className="shrink-0">{node.icon}</span>
        <span className="min-w-0 flex-1 truncate encogido:hidden">{node.label}</span>
        <ChevronDown
          aria-hidden
          className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 encogido:hidden ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="mt-0.5 mb-1 ml-[19px] flex flex-col gap-0.5 border-l border-sidebar-border pl-2 encogido:hidden">
          {links("min-h-11 md:min-h-8", onNavigate)}
        </div>
      )}

      {flyout && createPortal(
        <div
          ref={panel}
          id={panelId}
          role="group"
          aria-label={node.label}
          style={flyout}
          className="fixed z-[60] flex max-h-[calc(100dvh-1rem)] min-w-52 flex-col gap-0.5 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-lg"
        >
          <span className="px-2.5 pt-1 pb-1.5 text-[13px] font-semibold text-muted-foreground">{node.label}</span>
          {links("min-h-9 shrink-0 whitespace-nowrap", () => { setFlyout(null); onNavigate(); })}
        </div>,
        document.body
      )}
    </div>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const { logout, user } = useAuth();
  const { collapsed, setCollapsed, mobileOpen, setMobileOpen } = useSidebar();
  const [plegados, setPlegados] = useState<string[]>([]);

  const authUser: AuthUser = user
    ? { rol: user.rol, modulos: user.modulos ?? null }
    : null;

  const handleLogout = () => {
    logout();
    toast.info("Sesión cerrada correctamente");
  };

  const closeMobile = () => setMobileOpen(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [mobileOpen, setMobileOpen]);

  const allowedNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items
        .map((item) =>
          item.kind === "tree"
            ? {
                ...item,
                children: item.children.filter((c) => isAllowed(authUser, c)),
              }
            : item
        )
        .filter((item) =>
          item.kind === "tree"
            ? item.children.length > 0
            : isAllowed(authUser, item)
        ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      <aside
        aria-label="Menú principal"
        className={`
          fixed top-0 left-0 z-[60] flex h-dvh w-[min(300px,85vw)] flex-col border-r border-sidebar-border bg-sidebar select-none
          transition-[width,translate,visibility] duration-200 ease-out motion-reduce:transition-none
          md:visible md:z-50 md:w-(--sidebar-w) md:translate-x-0
          ${mobileOpen ? "translate-x-0" : "invisible -translate-x-full"}
        `}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 py-2 pr-3 pl-5 encogido:flex-col encogido:gap-1 encogido:px-3">
          <span className="flex h-11 items-center encogido:hidden">
            <BrandLogo variant="onLight" priority className="h-auto w-[156px] dark:hidden" />
            <BrandLogo variant="onDark" className="hidden h-auto w-[156px] dark:block" />
          </span>
          <span className="hidden h-11 items-center encogido:flex">
            <Image src="/exa-mark.png" alt="EXA ATI" width={34} height={34} className="h-auto w-[34px] dark:brightness-200" />
          </span>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="hidden size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento md:flex"
            title={collapsed ? "Abrir menú" : "Encoger menú"}
            aria-label={collapsed ? "Abrir menú" : "Encoger menú"}
          >
            {collapsed ? <PanelLeftOpen aria-hidden className="size-5" strokeWidth={1.8} /> : <PanelLeftClose aria-hidden className="size-5" strokeWidth={1.8} />}
          </button>
          <button
            type="button"
            onClick={closeMobile}
            className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent md:hidden"
            aria-label="Cerrar menú"
          >
            <X aria-hidden className="size-5" />
          </button>
        </div>

        <nav aria-label="Principal" className="flex flex-1 flex-col gap-2.5 overflow-x-hidden overflow-y-auto pr-0.5 pb-3 pl-3 [scrollbar-gutter:stable] encogido:px-3 encogido:[scrollbar-gutter:auto] encogido:[scrollbar-width:none]!">
          {allowedNavGroups.map((group, gi) => {
            const plegado = plegados.includes(group.group);
            return (
              <div key={gi} className={`flex flex-col gap-0.5 ${gi > 0 ? "border-t border-brand-gray-100 pt-2.5" : ""}`}>
                {group.group && (
                  <button
                    type="button"
                    aria-expanded={!plegado}
                    onClick={() => setPlegados((lista) => plegado ? lista.filter((g) => g !== group.group) : [...lista, group.group])}
                    className="flex min-h-9 cursor-pointer items-center justify-between rounded-lg px-2.5 text-left text-[13px] font-semibold text-muted-foreground hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento encogido:hidden"
                  >
                    {group.group}
                    <ChevronDown aria-hidden className={`size-4 transition-transform duration-200 ${plegado ? "-rotate-90" : ""}`} />
                  </button>
                )}
                <div className={`flex-col gap-0.5 encogido:flex ${plegado ? "hidden" : "flex"}`}>
                  {group.items.map((item) => {
                    if (item.kind === "tree") {
                      return (
                        <SidebarTree
                          key={item.label}
                          node={item}
                          pathname={pathname ?? null}
                          collapsed={collapsed}
                          onNavigate={closeMobile}
                        />
                      );
                    }

                    const isActive = isRouteActive(pathname, item.href, [item.href]);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={closeMobile}
                        title={collapsed ? item.label : undefined}
                        aria-label={item.label}
                        aria-current={isActive ? "page" : undefined}
                        className={`${itemBase} ${isActive ? itemActivo : itemInactivo}`}
                      >
                        <span className="shrink-0">{item.icon}</span>
                        <span className="min-w-0 truncate encogido:hidden">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="safe-area-bottom shrink-0 border-t border-sidebar-border">
          <div className="px-3 py-2">
            <button
              type="button"
              onClick={handleLogout}
              className={`${itemBase} ${itemInactivo} cursor-pointer`}
              title={collapsed ? "Cerrar sesión" : undefined}
              aria-label="Cerrar sesión"
            >
              <LogOut aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />
              <span className="encogido:hidden">Cerrar sesión</span>
            </button>
          </div>
        </div>
      </aside>

      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-[55] bg-black/40 md:hidden"
        />
      )}
    </>
  );
}
