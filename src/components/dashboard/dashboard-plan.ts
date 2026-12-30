import { Bell, BookOpen, Boxes, FileCheck, FilePlus, HandCoins, MessageSquare, Receipt, Shield, ShoppingCart, Truck, Users } from "lucide-react";
import { planAti } from "@/lib/plan-unico";
import type { SessionUser } from "@/lib/sriClient";

const shortcuts = {
  emitir: { label: "Emitir factura", href: "/emitir?tipo=01", module: "emitir", manager: true, icon: FilePlus, guide: "Emite facturas y sigue su autorización en el SRI." },
  documentos: { label: "Documentos", href: "/documentos", module: "documentos", icon: Receipt, guide: "Consulta las facturas de venta y compra, y revisa los comprobantes pendientes." },
  comprobantes: { label: "Comprobantes SRI", href: "/comprobantes", module: "comprobantes", icon: Receipt, guide: "Consulta los comprobantes sincronizados con el SRI." },
  cartera: { label: "Cuentas por cobrar", href: "/cuentas-por-cobrar", module: "cuentas-por-cobrar", icon: HandCoins, guide: "Revisa los valores pendientes de tus clientes." },
  inventario: { label: "Inventario", href: "/inventario", module: "inventario", icon: Boxes, guide: "Consulta existencias y mantén al día los productos del negocio." },
  alertas: { label: "Notificaciones", href: "/notificaciones", module: "notificaciones", icon: Bell, guide: "Revisa los avisos operativos de tu cuenta." },
  asistente: { label: "Asistente IA", href: "/asistente", module: "chat", icon: MessageSquare, guide: "Pregunta por tus comprobantes y la actividad de tu empresa." },
  tributario: { label: "Control tributario", href: "/control-tributario", module: "control-tributario", icon: FileCheck, guide: "Revisa tus obligaciones y el período tributario seleccionado." },
  declaraciones: { label: "Declaraciones", href: "/declaraciones", module: "declaraciones", icon: FileCheck, guide: "Consulta tus declaraciones y revisa los datos para el ATS." },
  contabilidad: { label: "Contabilidad", href: "/contabilidad", module: "contabilidad", icon: BookOpen, guide: "Revisa el plan de cuentas, el diario y el balance de la empresa activa." },
  guias: { label: "Guías de remisión", href: "/guias-remision", module: "guias-remision", icon: Truck, guide: "Consulta las guías de remisión de tu empresa." },
  comercio: { label: "Comercio", href: "/comercio", module: "ecommerce", icon: ShoppingCart, guide: "Consulta las operaciones de comercio de tu empresa." },
  nomina: { label: "Nómina", href: "/nomina/empleados", module: "nomina", manager: true, icon: Users, guide: "Gestiona empleados, roles de pago y el Formulario 107." },
  auditoria: { label: "Auditoría IA", href: "/auditoria", module: "auditoria-ia", manager: true, icon: Shield, guide: "Abre las revisiones de auditoría de la empresa activa." },
  equipo: { label: "Usuarios", href: "/administracion/usuarios", module: "admin", manager: true, icon: Users, guide: "Gestiona el acceso de las personas de tu equipo." },
} satisfies Record<string, { label: string; href: string; module: string; manager?: boolean; icon: typeof Bell; guide: string }>;

type ShortcutId = keyof typeof shortcuts;
const featured: Record<string, ShortcutId[]> = {
  "ati-basico": ["documentos", "emitir", "tributario"],
  "ati-negocio": ["inventario", "cartera", "alertas"],
  "ati-total": ["asistente", "tributario", "inventario"],
  "exa-ati": ["emitir", "inventario", "asistente"],
  emprendedor: ["emitir", "cartera", "inventario"],
  contador: ["tributario", "declaraciones", "contabilidad"],
  despacho: ["nomina", "auditoria", "equipo", "contabilidad"],
};

export function dashboardPlan(user: SessionUser | null, hasModule: (code: string) => boolean, canManage: boolean) {
  const code = user?.planCodigo;
  const ati = planAti(code);
  const preferred = code && Object.hasOwn(featured, code) ? featured[code] : [];
  const ids = new Set([...preferred, ...Object.keys(shortcuts) as ShortcutId[]]);
  const links = [...ids].map((id) => shortcuts[id]).filter((link) =>
    hasModule(link.module) && (!("manager" in link) || canManage));
  return { name: user?.planNombre || ati?.nombre, ati, links };
}
