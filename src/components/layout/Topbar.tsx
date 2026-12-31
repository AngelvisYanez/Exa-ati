"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import { esSuscripcionAti } from "@/lib/plan-unico";
import { useAuth } from "@/contexts/AuthContext";
import { useAssistant } from "@/components/assistant/AssistantProvider";
import { useTemaOscuro } from "@/lib/preferencias-ui";
import { sriClient } from "@/lib/sriClient";
import { ChevronLeft, ChevronDown, Check, Bell, LogOut, Settings, Building2, Plus, Loader2, X, KeyRound, Download, MessageSquare, Moon, Sun } from "lucide-react";
import { toast } from "sonner";

interface TopbarProps {
  title: string;
  /** Para pantallas que ya muestran su propio H1. */
  hideTitle?: boolean;
  period?: string;
  backLink?: {
    href: string;
    label: string;
  };
  lastSyncAt?: string | null;
  syncPendientes?: number;
  enProcesoCount?: number;
  pprCount?: number;
}

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  color: string;
  bg: string;
  dot: string;
  actionHref?: string;
};

const typeStyles: Record<string, { color: string; bg: string; dot: string }> = {
  vencimiento: { color: "text-aviso", bg: "bg-brand-amber-pale", dot: "bg-brand-amber" },
  presentacion: { color: "text-success", bg: "bg-success-pale", dot: "bg-exito-solido" },
  alerta: { color: "text-acento", bg: "bg-brand-red-subtle", dot: "bg-brand-red" },
  recordatorio: { color: "text-info", bg: "bg-info-pale", dot: "bg-info-solido" },
  sri: { color: "text-info", bg: "bg-info-pale", dot: "bg-info-solido" },
};

const control =
  "inline-flex h-10 cursor-pointer items-center rounded-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento";

/** "hoy, 08:10", "ayer, 17:42" o "28 dic, 09:05". */
function etiquetaSincronizacion(iso?: string | null) {
  const fecha = iso ? new Date(iso) : null;
  if (!fecha || Number.isNaN(fecha.getTime())) return null;
  const hora = fecha.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hour12: false });
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1);
  const dia = fecha.toDateString() === new Date().toDateString()
    ? "hoy"
    : fecha.toDateString() === ayer.toDateString()
      ? "ayer"
      : fecha.toLocaleDateString("es-EC", { day: "numeric", month: "short" });
  return `${dia}, ${hora}`;
}

export default function Topbar({ title, hideTitle = false, period, backLink, lastSyncAt, syncPendientes, enProcesoCount, pprCount }: TopbarProps) {
  const {
    user,
    hasSriLinked,
    activeRuc,
    rucList,
    switchEmpresa,
    createEmpresa,
    isLoading: authLoading,
    logout,
    hasModule,
  } = useAuth();
  const pathname = usePathname();
  const { setOpen: abrirAsistente } = useAssistant();
  const [oscuro, cambiarTema] = useTemaOscuro();
  const [sriOpen, setSriOpen] = useState(false);
  const sriRef = useRef<HTMLDivElement>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [vincularOpen, setVincularOpen] = useState(false);
  const [crearOpen, setCrearOpen] = useState(false);
  const [nuevaEmpresaNombre, setNuevaEmpresaNombre] = useState("");
  const [creando, setCreando] = useState(false);
  const [vincularRuc, setVincularRuc] = useState("");
  const [vincularPassword, setVincularPassword] = useState("");
  const [vinculando, setVinculando] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [connectorStatus, setConnectorStatus] = useState<"online" | "offline" | "unconfigured" | "unknown">("unknown");
  const [userName, setUserName] = useState("");
  const [userInitials, setUserInitials] = useState("—");
  const notifRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const empresas = user?.empresas ?? [];
  const maxEmpresas = typeof user?.maxEmpresas === "number" ? user.maxEmpresas : 1;
  const planUnico = esSuscripcionAti(user?.planCodigo);
  const canAddEmpresa = empresas.length < maxEmpresas;

  useEffect(() => {
    const activa = user?.empresaActiva;
    if (activa?.nombre) {
      setUserName(activa.nombre);
      const parts = activa.nombre.trim().split(/\s+/).filter(Boolean);
      setUserInitials(
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : activa.nombre.slice(0, 2).toUpperCase() || "—"
      );
      return;
    }
    if (user?.email) {
      const emailName = user.email.split("@")[0];
      setUserName(emailName);
      setUserInitials(emailName.slice(0, 2).toUpperCase());
    }
    if (!hasSriLinked) return;
    const activeCompany = rucList.find((r) => r.ruc === activeRuc);
    if (activeCompany) {
      const name = activeCompany.razonSocial || activeCompany.ruc || "";
      setUserName(name);
      const parts = name.trim().split(/\s+/).filter(Boolean);
      setUserInitials(
        parts.length >= 2
          ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
          : name.slice(0, 2).toUpperCase() || "—"
      );
    }
  }, [user, hasSriLinked, activeRuc, rucList]);

  useEffect(() => {
    const load = async () => {
      if (authLoading) return;
      if (!sriClient.isAuthenticated() || !hasSriLinked) {
        return;
      }
      try {
        const res = await sriClient.getNotificaciones();
        if (res.success && res.notifications) {
          setNotifications(
            res.notifications.map((n: any) => ({
              id: n.id,
              type: n.type,
              title: n.title,
              body: n.body,
              time: n.time,
              unread: n.unread,
              actionHref: n.actionHref,
              ...typeStyles[n.type] || typeStyles.recordatorio,
            }))
          );
        }
      } catch {
        // Vínculo SRI ya confirmado; no degradar a "Sin SRI" por fallo de notificaciones
      }
    };
    load();
  }, [hasSriLinked, authLoading]);

  useEffect(() => {
    if (authLoading || !sriClient.isAuthenticated()) {
      setConnectorStatus("unknown");
      return;
    }

    let cancelled = false;
    const poll = async () => {
      try {
        const token = typeof window !== "undefined" ? localStorage.getItem("sri_access_token") : null;
        const res = await fetch("/api/sri/local-connector/status", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: "no-store",
        });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { status?: string };
        if (cancelled) return;
        if (data.status === "online" || data.status === "offline" || data.status === "unconfigured") {
          setConnectorStatus(data.status);
        }
      } catch {
        /* no degradar UI por fallo puntual de status */
      }
    };

    void poll();
    const timer = window.setInterval(() => void poll(), 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [authLoading, user?.tenantId]);

  const unreadCount = notifications.filter((n) => n.unread).length;

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserDropdownOpen(false);
      }
      if (sriRef.current && !sriRef.current.contains(e.target as Node)) {
        setSriOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setNotifOpen(false);
      setUserDropdownOpen(false);
      setSriOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  const markAllRead = async () => {
    const prev = notifications;
    setNotifications((p) => p.map((n) => ({ ...n, unread: false })));
    try {
      await sriClient.markNotificacionesRead({ all: true });
    } catch {
      setNotifications(prev);
      toast.error("No se pudieron marcar como leídas");
    }
  };

  const handleVincular = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vincularRuc || !vincularPassword) return;
    setVinculando(true);
    try {
      const res = await sriClient.vincularSri(vincularRuc, vincularPassword);
      if (res.success) {
        toast.success("RUC vinculado a esta empresa");
        setVincularOpen(false);
        setVincularRuc("");
        setVincularPassword("");
        setUserDropdownOpen(false);
        window.location.reload();
      } else {
        toast.error(res.error || "Error al vincular");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error de red al vincular");
    } finally {
      setVinculando(false);
    }
  };

  const handleCrearEmpresa = async (e: React.FormEvent) => {
    e.preventDefault();
    const nombre = nuevaEmpresaNombre.trim();
    if (nombre.length < 2) {
      toast.error("Indica el nombre de la empresa");
      return;
    }
    if (!canAddEmpresa) {
      toast.error(`Tu plan permite hasta ${maxEmpresas} empresa(s). Actualiza el plan.`);
      return;
    }
    setCreando(true);
    try {
      await createEmpresa(nombre);
      toast.success("Empresa creada. Vincula el RUC en Configuración.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear la empresa");
      setCreando(false);
    }
  };

  const handleSwitchEmpresa = async (tenantId: string) => {
    if (tenantId === user?.tenantId) {
      setUserDropdownOpen(false);
      return;
    }
    setSwitchingId(tenantId);
    try {
      await switchEmpresa(tenantId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo cambiar de empresa");
      setSwitchingId(null);
    }
  };

  const enEspera = Math.max(syncPendientes ?? 0, (pprCount ?? 0) + (enProcesoCount ?? 0));
  const sincronizado = etiquetaSincronizacion(lastSyncAt);
  const conectorApagado = connectorStatus === "offline";
  const sinVincular = !authLoading && !hasSriLinked;
  const estadoSri = sinVincular
    ? "SRI sin vincular"
    : conectorApagado
    ? "Conector apagado"
    : sincronizado
      ? `SRI sincronizado ${sincronizado}`
      : connectorStatus === "online"
        ? "Conector encendido"
        : "Conector SRI";

  return (
    <header data-topbar className="sticky top-0 z-40 flex min-h-[60px] shrink-0 items-center justify-between gap-3 border-b border-brand-gray-200 bg-card px-3 select-none md:px-5 lg:px-7">
      <div className="flex min-w-0 items-center gap-2">
        {/* Empresa activa y cuenta */}
        <div ref={userMenuRef} className="relative min-w-0 shrink-0">
          <button
            type="button"
            onClick={() => setUserDropdownOpen(!userDropdownOpen)}
            aria-expanded={userDropdownOpen}
            aria-label={`Empresa activa: ${userName || user?.email || "Usuario"}. Cambiar de empresa o abrir la cuenta`}
            className={`${control} max-w-full gap-2.5 px-2 text-left hover:bg-brand-gray-100`}
          >
            <span aria-hidden className={`size-8 shrink-0 items-center justify-center rounded-lg bg-activo text-xs font-semibold text-acento ${hideTitle ? "hidden" : "flex 2xl:hidden"}`}>
              {userInitials}
            </span>
            <span className={`min-w-0 items-baseline gap-2.5 ${hideTitle ? "flex" : "hidden 2xl:flex"}`}>
              <span className="max-w-[38vw] truncate text-sm font-medium text-brand-gray-900 md:max-w-[220px] xl:max-w-[320px]">{userName || user?.email || "Usuario"}</span>
              {activeRuc && <span className="hidden font-mono text-[13px] text-brand-gray-900 xl:inline">{activeRuc}</span>}
            </span>
            <ChevronDown aria-hidden className={`size-4 shrink-0 text-brand-gray-600 transition-transform duration-200 ${userDropdownOpen ? "rotate-180" : ""}`} />
          </button>

          {userDropdownOpen && (
            <div className="absolute left-0 mt-1.5 max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto bg-card border border-brand-gray-200 rounded-xl shadow-lg z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              {/* Info del usuario */}
              <div className="px-4 py-3 border-b border-brand-gray-100 bg-brand-gray-50/50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-brand-red rounded-xl flex items-center justify-center font-bold text-sm text-white shrink-0 shadow-2xs">
                    {userInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-brand-gray-900 truncate">{userName || user?.email || "Usuario"}</p>
                    <p className="text-xs text-brand-gray-600 truncate">{user?.email || ""}</p>
                    {user?.planNombre ? (
                      <p className="text-xs font-semibold text-acento mt-0.5">
                        Plan {user.planNombre}
                        {!planUnico && typeof user.maxEmpresas === "number"
                          ? ` · hasta ${user.maxEmpresas} empresa${user.maxEmpresas === 1 ? "" : "s"}`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Lista de empresas (tenants) */}
              <div className="py-1">
                <div className="flex items-center justify-between px-4 py-1.5">
                  <span className="text-xs font-bold text-brand-gray-600 ">
                    Mis empresas
                    <span className="font-normal text-brand-gray-600">
                      {" "}
                      ({planUnico ? empresas.length : `${empresas.length}/${maxEmpresas}`})
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (planUnico) {
                        window.location.href = "/suscripcion";
                        return;
                      }
                      if (!canAddEmpresa) {
                        toast.message("Cupo del plan agotado", {
                          description: "Ve a Planes para ampliar el cupo de empresas.",
                          action: {
                            label: "Planes",
                            onClick: () => {
                              window.location.href = "/suscripcion";
                            },
                          },
                        });
                        return;
                      }
                      setCrearOpen(true);
                      setVincularOpen(false);
                    }}
                    className="flex items-center gap-1 text-xs font-bold text-acento hover:underline transition-colors cursor-pointer active:scale-95"
                  >
                    <Plus className="w-3 h-3" strokeWidth={2.5} />
                    Añadir
                  </button>
                </div>
                {empresas.map((item) => {
                  const isActive = item.id === user?.tenantId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!!switchingId}
                      onClick={() => void handleSwitchEmpresa(item.id)}
                      className={`w-full flex items-center gap-3 px-4 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-60 ${
                        isActive
                          ? "bg-brand-gray-100 font-semibold text-brand-gray-900"
                          : "text-brand-gray-600 hover:bg-brand-gray-50 hover:text-brand-gray-900"
                      }`}
                    >
                      <div
                        className={`p-1 rounded-md ${
                          isActive
                            ? "bg-brand-red text-white"
                            : "bg-brand-gray-100 text-brand-gray-600"
                        }`}
                      >
                        {switchingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Building2 className="w-3.5 h-3.5" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          className={`truncate ${
                            isActive ? "text-brand-gray-900 font-bold" : ""
                          }`}
                        >
                          {item.nombre}
                        </p>
                        <p className="text-xs text-brand-gray-600 font-mono">
                          {item.ruc || "Sin RUC — vincular SRI"}
                        </p>
                      </div>
                      {isActive && (
                        <Check
                          className="w-3.5 h-3.5 text-acento shrink-0"
                          strokeWidth={2.5}
                        />
                      )}
                    </button>
                  );
                })}
                {empresas.length === 0 && (
                  <div className="px-4 py-3 text-xs text-brand-gray-600 text-center">
                    No hay empresas en tu cuenta
                  </div>
                )}
                {!hasSriLinked && user?.tenantId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setVincularOpen(true);
                      setCrearOpen(false);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-semibold text-acento hover:bg-brand-red-subtle transition-colors cursor-pointer"
                  >
                    Vincular RUC SRI a esta empresa…
                  </button>
                ) : null}
              </div>

              {/* Formulario crear empresa */}
              {crearOpen && (
                <div className="border-t border-brand-gray-100 px-4 py-3 bg-brand-gray-50/40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-brand-gray-900">
                      Nueva empresa
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setCrearOpen(false);
                        setNuevaEmpresaNombre("");
                      }}
                      className="text-brand-gray-600 hover:text-brand-gray-700 transition-colors cursor-pointer"
                      aria-label="Cerrar"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2} />
                    </button>
                  </div>
                  <form onSubmit={handleCrearEmpresa} className="flex flex-col gap-2">
                    <input
                      type="text"
                      placeholder="Nombre comercial / razón social"
                      aria-label="Nombre de la empresa"
                      value={nuevaEmpresaNombre}
                      onChange={(e) => setNuevaEmpresaNombre(e.target.value)}
                      className="w-full h-10 px-2.5 text-sm rounded-lg border border-brand-gray-200 bg-card text-brand-gray-900 placeholder:text-brand-gray-600 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/20 transition-all"
                      required
                      minLength={2}
                      maxLength={255}
                    />
                    <button
                      type="submit"
                      disabled={creando}
                      className="w-full h-10 rounded-lg bg-brand-red text-white text-xs font-bold hover:bg-brand-red-bright disabled:opacity-50 transition-all duration-150 cursor-pointer flex items-center justify-center active:scale-[0.98] shadow-2xs"
                    >
                      {creando ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        "Crear y cambiar"
                      )}
                    </button>
                  </form>
                </div>
              )}

              {/* Formulario de vincular RUC a la empresa activa */}
              {vincularOpen && (
                <div className="border-t border-brand-gray-100 px-4 py-3 bg-brand-gray-50/40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-brand-gray-900">
                      Vincular RUC SRI
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVincularOpen(false);
                        setVincularRuc("");
                        setVincularPassword("");
                      }}
                      className="text-brand-gray-600 hover:text-brand-gray-700 transition-colors cursor-pointer"
                      aria-label="Cerrar vinculación"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2} />
                    </button>
                  </div>
                  <form onSubmit={handleVincular} className="flex flex-col gap-2">
                    <input
                      type="text"
                      placeholder="RUC"
                      aria-label="RUC de 13 dígitos"
                      value={vincularRuc}
                      onChange={(e) =>
                        setVincularRuc(e.target.value.replace(/\D/g, "").slice(0, 13))
                      }
                      className="w-full h-10 px-2.5 text-sm rounded-lg border border-brand-gray-200 bg-card text-brand-gray-900 placeholder:text-brand-gray-600 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/20 transition-all"
                      required
                    />
                    <div className="relative">
                      <input
                        type="password"
                        placeholder="Contraseña SRI"
                        aria-label="Contraseña del portal SRI"
                        value={vincularPassword}
                        onChange={(e) => setVincularPassword(e.target.value)}
                        className="w-full h-10 px-2.5 pr-8 text-sm rounded-lg border border-brand-gray-200 bg-card text-brand-gray-900 placeholder:text-brand-gray-600 outline-none focus:border-brand-red focus:ring-2 focus:ring-brand-red/20 transition-all"
                        required
                      />
                      <KeyRound
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-brand-gray-600 pointer-events-none"
                        strokeWidth={1.5}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={vinculando}
                      className="w-full h-10 rounded-lg bg-brand-red text-white text-xs font-bold hover:bg-brand-red-bright disabled:opacity-50 transition-all duration-150 cursor-pointer flex items-center justify-center active:scale-[0.98] shadow-2xs"
                    >
                      {vinculando ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        "Vincular"
                      )}
                    </button>
                  </form>
                </div>
              )}

              {/* Acciones */}
              <div className="border-t border-brand-gray-100 py-1 bg-brand-gray-50/20">
                <Link
                  href="/configuracion"
                  onClick={() => setUserDropdownOpen(false)}
                  className="flex items-center gap-3 px-4 py-2 text-xs font-medium text-brand-gray-700 hover:bg-brand-gray-100 hover:text-brand-gray-900 transition-colors"
                >
                  <Settings className="w-3.5 h-3.5" strokeWidth={1.8} />
                  Configuración
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setUserDropdownOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2 text-xs font-medium text-brand-gray-700 hover:bg-brand-red-subtle hover:text-acento transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" strokeWidth={1.8} />
                  Cerrar sesión
                </button>
              </div>
            </div>
          )}
        </div>

        {!hideTitle && (
          <div className="flex min-w-0 items-center gap-2 border-l border-brand-gray-200 pl-3">
            {backLink ? (
              <>
                <Link
                  href={backLink.href}
                  className="flex min-h-10 shrink-0 items-center gap-1 text-sm font-medium text-brand-gray-600 transition-colors hover:text-brand-gray-900"
                >
                  <ChevronLeft aria-hidden className="size-4" />
                  <span className="max-sm:sr-only">{backLink.label}</span>
                </Link>
                <span aria-hidden className="text-brand-gray-300 max-sm:hidden">/</span>
              </>
            ) : null}
            <span className="truncate text-[15px] font-semibold text-brand-gray-900">{title}</span>
            {period ? <span className="hidden shrink-0 text-sm text-brand-gray-600 lg:inline">{period}</span> : null}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Estado del SRI y del conector */}
        <div ref={sriRef} className="relative">
          <button
            type="button"
            onClick={() => setSriOpen((o) => !o)}
            aria-expanded={sriOpen}
            aria-label={`Estado del SRI: ${estadoSri}`}
            className={`${control} gap-2 px-2.5 text-[13px] hover:bg-brand-gray-100 ${conectorApagado || sinVincular ? "font-semibold text-aviso" : "text-brand-gray-600"}`}
          >
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${conectorApagado || sinVincular ? "bg-brand-amber" : sincronizado || connectorStatus === "online" ? "bg-exito-solido" : "bg-brand-gray-400"}`} />
            <span className={`whitespace-nowrap ${hideTitle ? "max-md:hidden" : "max-xl:hidden"}`} aria-live="polite">{estadoSri}</span>
            <span aria-hidden className={hideTitle ? "md:hidden" : "xl:hidden"}>SRI</span>
          </button>
          {sriOpen && (
            <div className="absolute right-0 top-12 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-brand-gray-200 bg-card p-4 text-sm text-brand-gray-900 shadow-lg max-sm:-right-12">
              <p className="font-semibold">
                {connectorStatus === "online" ? "Conector encendido" : conectorApagado ? "Conector apagado" : "Conector del SRI"}
              </p>
              <p className="mt-1 text-brand-gray-600">
                {connectorStatus === "online"
                  ? "Está listo para descargar comprobantes del SRI."
                  : conectorApagado
                    ? "Ábrelo en el computador donde lo instalaste para volver a sincronizar."
                    : "Instálalo en un computador con Windows para descargar comprobantes del SRI."}
              </p>
              {sincronizado && <p className="mt-3 text-brand-gray-600">Última sincronización: {sincronizado}</p>}
              {enEspera > 0 && (
                <Link href="/documentos?estado=EN_PROCESO" onClick={() => setSriOpen(false)} className="mt-1 flex min-h-10 items-center font-semibold text-acento hover:underline">
                  Ver {enEspera} en espera del SRI
                </Link>
              )}
              <a
                href="/api/sri/local-connector/download"
                download="Conector-SRI.exe"
                className="mt-3 flex min-h-10 items-center justify-center gap-2 rounded-lg border border-brand-gray-200 px-3 font-semibold hover:bg-brand-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento"
              >
                <Download aria-hidden className="size-4" /> Descargar conector
              </a>
            </div>
          )}
        </div>

        {pathname !== "/asistente" && (
          <button
            type="button"
            onClick={() => abrirAsistente(true)}
            aria-haspopup="dialog"
            aria-label="Preguntar a la IA"
            className={`${control} justify-center gap-2 border border-brand-gray-200 text-sm font-semibold text-brand-gray-900 hover:bg-brand-gray-100 w-10 lg:w-auto lg:px-3.5 ${hasModule("chat") ? "max-md:hidden" : ""}`}
          >
            <MessageSquare aria-hidden className="size-[18px]" strokeWidth={1.8} />
            <span className="hidden lg:inline">Preguntar a la IA</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => cambiarTema(!oscuro)}
          aria-label={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          title={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          className={`${control} w-10 justify-center border border-brand-gray-200 text-brand-gray-900 hover:bg-brand-gray-100`}
        >
          {oscuro ? <Sun aria-hidden className="size-[18px]" strokeWidth={1.8} /> : <Moon aria-hidden className="size-[18px]" strokeWidth={1.8} />}
        </button>

        <div ref={notifRef} className="relative">
          <button
            id="notif-bell-btn"
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-expanded={notifOpen}
            className={`${control} relative w-10 justify-center border border-brand-gray-200 text-brand-gray-900 hover:bg-brand-gray-100`}
            aria-label={unreadCount > 0 ? `Notificaciones, ${unreadCount} sin leer` : "Notificaciones"}
          >
            <Bell aria-hidden className="size-[18px]" strokeWidth={1.8} />
            {unreadCount > 0 && (
              <span aria-hidden className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-red px-1 text-[11px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-12 w-80 max-w-[calc(100vw-2rem)] bg-card border border-brand-gray-200 rounded-xl shadow-lg z-50 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="flex items-center justify-between px-4 py-3 border-b border-brand-gray-100 bg-brand-gray-50/50">
                <span className="text-[13px] font-bold text-brand-gray-900">Notificaciones</span>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-xs font-bold text-acento hover:underline cursor-pointer transition-colors"
                  >
                    Marcar todas como leídas
                  </button>
                )}
              </div>

              <div className="flex flex-col divide-y divide-brand-gray-100 max-h-72 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[13px] text-brand-gray-600">
                    {sriClient.isAuthenticated()
                      ? "No hay notificaciones pendientes"
                      : "Inicia sesión para ver notificaciones reales"}
                  </div>
                ) : (
                  notifications.map((n) => (
                    <Link
                      key={n.id}
                      href={n.actionHref || "/notificaciones"}
                      onClick={() => {
                        setNotifications((prev) =>
                          prev.map((x) => (x.id === n.id ? { ...x, unread: false } : x))
                        );
                        setNotifOpen(false);
                        if (n.unread) {
                          void sriClient.markNotificacionesRead({ ids: [n.id] }).catch(() => {});
                        }
                      }}
                      className={`flex items-start gap-3 px-4 py-3 ${n.unread ? "bg-activo/40" : "bg-card"} hover:bg-brand-gray-50 transition-colors`}
                    >
                      <div className={`mt-1 w-2 h-2 rounded-full shrink-0 ${n.unread ? n.dot : "bg-brand-gray-300"}`} />
                      <div className="flex-1 min-w-0">
                        <p className="text-[13px] font-bold text-brand-gray-900 truncate">{n.title}</p>
                        <p className="text-xs text-brand-gray-600 truncate">{n.body}</p>
                      </div>
                      <span className="text-xs text-brand-gray-600 shrink-0 whitespace-nowrap">{n.time}</span>
                    </Link>
                  ))
                )}
              </div>

              <div className="border-t border-brand-gray-100 px-4 py-2.5 bg-brand-gray-50/30">
                <Link
                  href="/notificaciones"
                  onClick={() => setNotifOpen(false)}
                  className="text-[13px] font-bold text-acento hover:underline transition-colors"
                >
                  Ver todas las notificaciones →
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
