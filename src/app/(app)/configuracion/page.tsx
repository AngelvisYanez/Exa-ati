"use client";

import { useCallback, useEffect, useRef, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Topbar from "@/components/layout/Topbar";
import WhatsAppMobilePanel from "@/components/panels/WhatsAppMobilePanel";
import IaConfigPanel from "@/components/panels/IaConfigPanel";
import { IA_CONFIG_ROLES } from "@/lib/ia-config-access";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import ProxyConfigPanel from "@/components/panels/ProxyConfigPanel";
import { VincularSriForm } from "@/components/configuracion/VincularSriForm";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import ListToolbar from "@/components/lists/ListToolbar";
import { RecordCard, RecordGrid } from "@/components/lists/RecordGrid";
import { useViewMode } from "@/components/lists/useViewMode";
import { sriClient, setAuthToken } from "@/lib/sriClient";
import { apiFetch } from "@/lib/apiFetch";
import { useAuth } from "@/contexts/AuthContext";
import { planAti } from "@/lib/plan-unico";
import { toast } from "sonner";
import {
  User,
  Users,
  Bell,
  MessageSquare,
  Bot,
  Building2,
  Plus,
  Edit,
  Trash2,
  Smartphone,
  Mail,
  Code,
  Loader2,
  X,
  ShieldCheck,
  FileCheck2,
  RefreshCw,
  Zap,
  CheckCircle2,
  AlertCircle,
  Upload,
} from "lucide-react";
import {
  ConfigTabsNav,
  type ConfigTabDef,
  configTabHref,
} from "@/components/configuracion/ConfigTabs";

const generalTab: ConfigTabDef = {
  id: "general",
  label: "Empresa y SRI",
  description: "Perfil tributario, firma electrónica y empresas vinculadas.",
  icon: Building2,
};

const tabs: ConfigTabDef[] = [
  generalTab,
  {
    id: "notificaciones",
    label: "Notificaciones",
    description: "Elige por dónde llegan los avisos de la empresa activa.",
    icon: Bell,
  },
  {
    id: "integraciones",
    label: "Móvil y WhatsApp",
    description: "Vincula un dispositivo y consulta el estado del canal de WhatsApp.",
    icon: MessageSquare,
  },
  {
    id: "clientes",
    label: "Usuarios y accesos",
    description: "Administra las cuentas de clientes y los RUC a los que tienen acceso.",
    roles: ["ADMIN", "SUPERADMIN"],
    icon: Users,
  },
  {
    id: "ia",
    label: "Inteligencia IA",
    description: "Configura los agentes y las conexiones del asistente en esta empresa.",
    roles: IA_CONFIG_ROLES,
    icon: Bot,
  },
  {
    id: "desarrollo",
    label: "Conexión al SRI",
    description: "Revisa el modo de conexión que usa esta empresa.",
    roles: ["SUPERADMIN", "ADMIN"],
    icon: Code,
  },
];

function ConfiguracionContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const { user, activeRuc, refreshSriStatus, setActiveRuc } = useAuth();
  const whatsappPermitido = planAti(user?.planCodigo)?.whatsapp !== 0;

  const allowedTabs = tabs.filter((t) => {
    if (!t.roles) return true;
    return user && t.roles.includes(user.rol);
  });

  const canManageUsers = allowedTabs.some((tab) => tab.id === "clientes");
  const currentTab = allowedTabs.find((tab) => tab.id === tabParam) ?? generalTab;
  const activeTab = currentTab.id;
  const needsIssuer = activeTab === "general" || activeTab === "notificaciones";
  const [loading, setLoading] = useState(true);
  const configRequest = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [perfil, setPerfil] = useState<any>(null);
  const [emisores, setEmisores] = useState<any[]>([]);
  const [whatsappInfo, setWhatsappInfo] = useState<{ numero: string | null; estado: string } | null>(null);
  const [emailNotif, setEmailNotif] = useState(false);
  const [whatsappNotif, setWhatsappNotif] = useState(true);
  const [appNotif, setAppNotif] = useState(true);
  const [emailDisponible, setEmailDisponible] = useState(false);
  const [loginBanner, setLoginBanner] = useState<string | null>(null);
  const [vincularOpen, setVincularOpen] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  // Estados para subida de certificado
  const [showCertUpload, setShowCertUpload] = useState(false);
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState("");
  const [certRuc, setCertRuc] = useState("");
  const [uploadingCert, setUploadingCert] = useState(false);
  const [certResult, setCertResult] = useState<any>(null);
  const [nombreComercial, setNombreComercial] = useState("");
  const [direccionEmpresa, setDireccionEmpresa] = useState("");
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoInputKey, setLogoInputKey] = useState(0);
  const [quitarLogo, setQuitarLogo] = useState(false);
  const [savingEmpresa, setSavingEmpresa] = useState(false);
  const logoPickGen = useRef(0);

  // Estados para Clientes
  const [clientes, setClientes] = useState<any[]>([]);
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [errorClientes, setErrorClientes] = useState(false);
  const clientesRequest = useRef(0);
  const [userSearch, setUserSearch] = useState("");
  const [userView, setUserView] = useViewMode("config-usuarios");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [clientNombre, setClientNombre] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPassword, setClientPassword] = useState("");
  const [clientRuc, setClientRuc] = useState("");
  const [clientRol, setClientRol] = useState("USER");
  const [submittingClient, setSubmittingClient] = useState(false);

  // Estados para Edición de Usuarios
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editClientId, setEditClientId] = useState("");
  const [editNombre, setEditNombre] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editRuc, setEditRuc] = useState("");
  const [editRol, setEditRol] = useState("USER");
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Diálogos de confirmación
  const [showRucDisconnectConfirm, setShowRucDisconnectConfirm] = useState(false);
  const [rucToDisconnect, setRucToDisconnect] = useState<string | null>(null);
  const [showDeleteClientConfirm, setShowDeleteClientConfirm] = useState(false);
  const [clientToDeleteId, setClientToDeleteId] = useState<string | null>(null);
  const [clientToDeleteName, setClientToDeleteName] = useState<string | null>(null);

  const handleTestSriConnection = async () => {
    setTestingConnection(true);
    try {
      const res = await sriClient.testSriConnection();
      if (res.success) {
        toast.success(
          `Conexión exitosa con el SRI (${res.ambiente || "PRODUCCIÓN"}). Recepción: OK, Autorización: OK`
        );
      } else {
        toast.error(`Fallo en la conexión: ${res.error || "Error de red"}`);
      }
    } catch (err: any) {
      toast.error(`Error al conectar con el SRI: ${err.message || "Error de red"}`);
    } finally {
      setTestingConnection(false);
    }
  };

  useEffect(() => {
    const code = searchParams.get("code");
    if (code) {
      (async () => {
        try {
          const res = await fetch("/api/sri/mobile-exchange", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
          });
          const data = await res.json();
          if (res.ok && (data.accessToken || data.token)) {
            setAuthToken(data.accessToken || data.token);
            setLoginBanner("Sesión móvil vinculada correctamente.");
            toast.success("Sesión móvil vinculada correctamente");
          } else {
            toast.error(data.message || "Código móvil inválido o expirado");
          }
        } catch {
          toast.error("Error al canjear el código móvil");
        }
        window.history.replaceState(null, "", configTabHref("integraciones"));
      })();
      return;
    }

    const token = searchParams.get("token");
    if (token) {
      setAuthToken(token);
      setLoginBanner("Sesión móvil vinculada correctamente.");
      toast.success("Sesión móvil vinculada correctamente");
      window.history.replaceState(null, "", configTabHref("integraciones"));
    } else if (searchParams.get("logged") === "1") {
      setLoginBanner("Sesión móvil vinculada correctamente.");
      window.history.replaceState(null, "", configTabHref("integraciones"));
    }
  }, [searchParams]);

  const loadConfig = useCallback(async () => {
    const request = ++configRequest.current;
    setLoading(true);
    setError(null);
    if (!sriClient.isAuthenticated()) {
      setError("Inicia sesión para ver la configuración de tu emisor.");
      setLoading(false);
      return;
    }
    try {
      const res = await sriClient.getConfiguracion();
      if (request !== configRequest.current) return;
      if (res.success) {
        setPerfil(res.perfil);
        setEmisores(res.emisores || []);
        setWhatsappInfo(res.whatsapp);
        setAppNotif(res.notificaciones?.app ?? true);
        setEmailNotif(res.notificaciones?.email ?? false);
        setWhatsappNotif(res.notificaciones?.whatsapp ?? true);
        setEmailDisponible(Boolean(res.notificaciones?.emailDisponible));
      } else {
        setError(res.message || "No se pudo cargar la configuración.");
      }
    } catch (err: any) {
      if (request !== configRequest.current) return;
      if (
        err.message?.includes("404") ||
        err.message?.includes("not encontrado") ||
        err.message?.includes("no encontrado")
      ) {
        setPerfil(null);
      } else {
        setError(err.message || "Error al cargar configuración");
      }
    } finally {
      if (request === configRequest.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
    return () => { configRequest.current++; };
  }, [activeRuc, user?.tenantId, loadConfig]);

  useEffect(() => {
    if (!perfil) return;
    setNombreComercial(perfil.nombreComercial || "");
    setDireccionEmpresa(perfil.direccion || "");
    setLogoFile(null);
    setQuitarLogo(false);
    if (!perfil.tieneLogo) {
      setLogoPreview(null);
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    const gen = logoPickGen.current;
    void (async () => {
      const res = await apiFetch(`/api/sri/emisor/logo?ruc=${encodeURIComponent(perfil.ruc)}`);
      if (!res.ok || cancelled) return;
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      if (!cancelled && logoPickGen.current === gen) setLogoPreview(objectUrl);
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [perfil]);

  const loadClientes = useCallback(async () => {
    if (!canManageUsers) return;
    const request = ++clientesRequest.current;
    setLoadingClientes(true);
    setErrorClientes(false);
    try {
      const res = await sriClient.getClientes();
      if (request !== clientesRequest.current) return;
      if (res.success && res.clientes) {
        setClientes(res.clientes);
      } else {
        setErrorClientes(true);
      }
    } catch {
      if (request === clientesRequest.current) setErrorClientes(true);
    } finally {
      if (request === clientesRequest.current) setLoadingClientes(false);
    }
  }, [canManageUsers]);

  useEffect(() => {
    if (activeTab !== "clientes") return;
    setClientes([]);
    void loadClientes();
    return () => { clientesRequest.current++; };
  }, [activeTab, user?.tenantId, loadClientes]);

  const handleLogoPick = (file: File | null) => {
    if (!file) return;
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      toast.error("El logo debe ser PNG o JPG");
      return;
    }
    if (file.size > 800 * 1024) {
      toast.error("El logo debe pesar menos de 800 KB");
      return;
    }
    setLogoFile(file);
    setQuitarLogo(false);
    logoPickGen.current += 1;
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(typeof reader.result === "string" ? reader.result : null);
    reader.readAsDataURL(file);
  };

  const saveEmpresa = async () => {
    setSavingEmpresa(true);
    try {
      const body = new FormData();
      body.set("nombreComercial", nombreComercial);
      body.set("direccion", direccionEmpresa);
      if (logoFile) body.set("logo", logoFile);
      if (quitarLogo) body.set("quitarLogo", "1");
      const res = await apiFetch("/api/sri/emisor", { method: "PATCH", body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "No se pudo guardar la empresa");
      toast.success("Datos de la empresa guardados. El logo aparecerá en el RIDE.");
      setLogoInputKey((key) => key + 1);
      await loadConfig();
    } catch (err: any) {
      toast.error(err.message || "Error al guardar la empresa");
    } finally {
      setSavingEmpresa(false);
    }
  };

  const handleDisconnectRuc = (ruc: string) => {
    setRucToDisconnect(ruc);
    setShowRucDisconnectConfirm(true);
  };

  const confirmDisconnectRuc = async () => {
    if (!rucToDisconnect) return;
    try {
      const res = await sriClient.desvincularSri(rucToDisconnect);
      if (res.success) {
        toast.success("RUC desvinculado correctamente");
        await refreshSriStatus();
        await loadConfig();
      } else {
        toast.error(res.message || "Error al desvincular RUC");
      }
    } catch (err: any) {
      toast.error(err.message || "Error al desvincular");
    } finally {
      setShowRucDisconnectConfirm(false);
      setRucToDisconnect(null);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingClient(true);
    try {
      const res = await sriClient.createCliente({
        email: clientEmail,
        password: clientPassword,
        nombre: clientNombre,
        ruc: clientRuc || undefined,
        rol: clientRol,
      });
      if (res.success) {
        toast.success("Usuario creado correctamente");
        setIsCreateModalOpen(false);
        setClientEmail("");
        setClientPassword("");
        setClientNombre("");
        setClientRuc("");
        setClientRol("USER");
        await loadClientes();
      } else {
        toast.error(res.message || "Error al registrar usuario");
      }
    } catch (err: any) {
      toast.error(err.message || "Error al crear usuario");
    } finally {
      setSubmittingClient(false);
    }
  };

  const handleOpenEditModal = (c: any) => {
    setEditClientId(c.id);
    setEditNombre(c.nombre || "");
    setEditEmail(c.email || "");
    setEditPassword("");
    setEditRuc(c.ruc || "");
    setEditRol(c.rol || "USER");
    setIsEditModalOpen(true);
  };

  const handleUpdateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEdit(true);
    try {
      const res = await sriClient.updateCliente(editClientId, {
        nombre: editNombre,
        email: editEmail,
        password: editPassword || undefined,
        ruc: editRuc || null,
        rol: editRol,
      });
      if (res.success) {
        toast.success("Usuario actualizado correctamente");
        setIsEditModalOpen(false);
        await loadClientes();
      } else {
        toast.error(res.message || "Error al actualizar usuario");
      }
    } catch (err: any) {
      toast.error(err.message || "Error al actualizar");
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleUpdateClientRuc = async (clientId: string, ruc: string) => {
    try {
      const res = await sriClient.updateCliente(clientId, { ruc });
      if (res.success) {
        toast.success("Empresa/RUC asociada al cliente correctamente");
        await loadClientes();
      } else {
        toast.error(res.message || "Error al asociar RUC");
      }
    } catch (err: any) {
      toast.error(err.message || "Error de red");
    }
  };

  const handleToggleClientStatus = async (clientId: string, currentStatus: boolean) => {
    try {
      const res = await sriClient.updateCliente(clientId, { activo: !currentStatus });
      if (res.success) {
        toast.success("Estado del usuario actualizado");
        await loadClientes();
      } else {
        toast.error(res.message || "Error al modificar estado");
      }
    } catch (err: any) {
      toast.error(err.message || "Error de red");
    }
  };

  const handleDeleteClient = (clientId: string, nombre: string) => {
    setClientToDeleteId(clientId);
    setClientToDeleteName(nombre);
    setShowDeleteClientConfirm(true);
  };

  const confirmDeleteClient = async () => {
    if (!clientToDeleteId) return;
    try {
      const res = await sriClient.deleteCliente(clientToDeleteId);
      if (res.success) {
        toast.success("Usuario cliente eliminado correctamente");
        await loadClientes();
      } else {
        toast.error(res.message || "Error al eliminar cliente");
      }
    } catch (err: any) {
      toast.error(err.message || "Error de red");
    } finally {
      setShowDeleteClientConfirm(false);
      setClientToDeleteId(null);
      setClientToDeleteName(null);
    }
  };

  /** Guarda solo el canal que cambió; si falla, devuelve el interruptor a su estado. */
  const savePrefs = async (
    cambio: Parameters<typeof sriClient.updateConfiguracion>[0],
    revertir: () => void
  ) => {
    try {
      const res = await sriClient.updateConfiguracion(cambio);
      if (!res.success) throw new Error(res.message);
    } catch (err) {
      revertir();
      toast.error((err instanceof Error && err.message) || "Error al guardar preferencias");
    }
  };

  const initials = perfil?.razonSocial
    ? perfil.razonSocial
        .split(" ")
        .filter(Boolean)
        .slice(0, 2)
        .map((w: string) => w[0])
        .join("")
        .toUpperCase()
    : "OF";

  const formatSync = (dateStr: string | null) => {
    if (!dateStr) return "Nunca";
    const diffMin = Math.floor((Date.now() - new Date(dateStr).getTime()) / 60000);
    if (diffMin < 60) return `Hace ${diffMin} min`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `Hace ${diffH} h`;
    return new Date(dateStr).toLocaleDateString("es-EC");
  };

  const waEstadoLabel =
    whatsappInfo?.estado === "CONECTADO"
      ? "Conectado"
      : whatsappInfo?.estado === "VINCULANDO"
      ? "Falta escanear el QR"
      : "Desconectado";

  const userQuery = userSearch.trim().toLowerCase();
  const clientesVisibles = userQuery
    ? clientes.filter((c) =>
        `${c.nombre ?? ""} ${c.email ?? ""} ${c.rol ?? ""} ${c.ruc ?? ""}`.toLowerCase().includes(userQuery)
      )
    : clientes;

  return (
    <>
      <title>Configuración - EXA ATI</title>
      <meta
        name="description"
        content="Configuración de seguridad, contribuyente, notificaciones e integraciones."
      />

      <Topbar title="Configuración" period="" />

      <main className="ui-page flex-1">
        <PageHeader
          title="Configuración"
          description={canManageUsers
            ? "Ajustes de la empresa activa, accesos del equipo e integraciones."
            : "Consulta el perfil tributario y ajusta los canales de aviso de tu empresa."}
          actions={perfil && !loading && (
            <div className="flex min-w-0 max-w-full items-center gap-2.5 rounded-xl border border-brand-gray-200 bg-white px-3 py-2 sm:max-w-64">
              <Building2 aria-hidden className="size-4 shrink-0 text-brand-red" />
              <div className="min-w-0">
                <p className="text-xs text-brand-gray-600">Emisor activo</p>
                <p className="truncate text-sm font-semibold text-brand-gray-900" title={perfil.razonSocial}>{perfil.razonSocial}</p>
                <p className="font-mono text-xs text-brand-gray-600">{perfil.ruc}</p>
              </div>
            </div>
          )}
        />

        {loginBanner && (
          <div role="status" className="bg-success-pale border border-success-light/40 text-success text-xs sm:text-sm rounded-xl px-4 py-3 flex items-center gap-2 shadow-2xs">
            <CheckCircle2 aria-hidden className="w-4 h-4 text-success shrink-0" />
            <span>{loginBanner}</span>
          </div>
        )}

        <div className="grid min-w-0 gap-4 xl:grid-cols-[13rem_minmax(0,1fr)] xl:items-start xl:gap-5 2xl:grid-cols-[15rem_minmax(0,1fr)]">
          <ConfigTabsNav tabs={allowedTabs} activeTab={activeTab} />
          <section className="min-w-0 space-y-4" aria-labelledby="configuracion-seccion">
            <div className="border-b border-brand-gray-200 pb-3">
              <h2 id="configuracion-seccion" className="text-lg font-bold text-brand-gray-900">{currentTab.label}</h2>
              <p className="mt-0.5 text-sm leading-relaxed text-brand-gray-600">{currentTab.description}</p>
            </div>

        {needsIssuer && loading ? (
          <div role="status" className="flex min-h-36 items-center justify-center gap-2 rounded-xl border border-brand-gray-200 bg-white px-4 text-sm text-brand-gray-600">
            <Loader2 aria-hidden className="size-5 animate-spin text-brand-red motion-reduce:animate-none" />
            <span>Cargando configuración…</span>
          </div>
        ) : needsIssuer && error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p role="alert" className="flex min-w-0 items-center gap-2 text-sm text-amber-900">
              <AlertCircle aria-hidden className="size-4 shrink-0" /> {error}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void loadConfig()}>Reintentar</Button>
          </div>
        ) : (
          <>
            {/* TAB GENERAL & SRI */}
            {activeTab === "general" && (
              <div className="flex min-w-0 flex-col gap-4">
                {perfil ? (
                  <>
                {/* Perfil del Contribuyente */}
                <section className="bg-white border border-brand-gray-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h2 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-brand-red" />
                        Perfil del Contribuyente
                      </h2>
                      <p className="text-[11px] text-brand-gray-500 mt-0.5">
                        Nombre comercial, dirección y logo de la empresa vinculada a este RUC. Se usan en el RIDE.
                      </p>
                    </div>
                    <Badge className="bg-success-pale text-success hover:bg-success-pale font-semibold text-[11px] px-2.5 py-0.5">
                      RUC vinculado
                    </Badge>
                  </div>

                  <div className="p-5 flex flex-col gap-5">
                    <div className="flex items-center gap-4">
                      {logoPreview && !quitarLogo ? (
                        <img
                          src={logoPreview}
                          alt="Logo de la empresa"
                          className="w-14 h-14 rounded-2xl object-contain bg-white border border-brand-gray-200 shrink-0"
                        />
                      ) : (
                        <div aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-brand-red-subtle text-lg font-bold text-brand-red">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-brand-gray-900 truncate">
                          {perfil.razonSocial}
                        </h3>
                        <p className="text-xs text-brand-gray-500 font-medium">
                          {perfil.regimen} · Ambiente {perfil.ambiente}
                        </p>
                        <p className="text-xs font-mono text-brand-gray-400 font-semibold mt-0.5">
                          RUC: {perfil.ruc}
                        </p>
                      </div>
                    </div>

                    <details className="rounded-xl border border-brand-gray-200">
                      <summary className="cursor-pointer rounded-xl px-3.5 py-3 text-sm font-semibold text-brand-gray-800 hover:bg-brand-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
                        Editar datos del contribuyente
                      </summary>
                      <div className="grid grid-cols-1 gap-3 border-t border-brand-gray-100 p-3.5 sm:grid-cols-2">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-brand-gray-700">Nombre comercial</span>
                        <Input
                          value={nombreComercial}
                          onChange={(e) => setNombreComercial(e.target.value)}
                          placeholder="Nombre que aparece en el RIDE"
                          maxLength={300}
                        />
                      </label>
                      <label className="flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-brand-gray-700">Dirección</span>
                        <Input
                          value={direccionEmpresa}
                          onChange={(e) => setDireccionEmpresa(e.target.value)}
                          placeholder="Dirección de la matriz"
                          maxLength={500}
                        />
                      </label>
                      <label className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className="text-xs font-semibold text-brand-gray-700">Logo (PNG o JPG, máx. 800 KB)</span>
                        <Input
                          key={logoInputKey}
                          type="file"
                          accept="image/png,image/jpeg"
                          onChange={(e) => handleLogoPick(e.target.files?.[0] || null)}
                        />
                      </label>
                      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                        <Button
                          type="button"
                          size="sm"
                          className="bg-brand-red hover:bg-brand-red-bright text-white"
                          disabled={savingEmpresa}
                          onClick={saveEmpresa}
                        >
                          {savingEmpresa ? "Guardando…" : "Guardar empresa"}
                        </Button>
                        {(logoPreview || perfil.tieneLogo) && !quitarLogo ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setQuitarLogo(true);
                              setLogoFile(null);
                              setLogoPreview(null);
                            }}
                          >
                            Quitar logo
                          </Button>
                        ) : null}
                      </div>
                      </div>
                    </details>

                    <dl className="grid grid-cols-1 gap-x-5 gap-y-3 border-t border-brand-gray-100 pt-4 min-[360px]:grid-cols-2 lg:grid-cols-3">
                      {[
                        { label: "Régimen tributario", value: perfil.regimen || "Sin registrar" },
                        { label: "Estado en SRI", value: perfil.estadoSri, highlight: perfil.estadoSri === "ACTIVO" },
                        { label: "Última sincronización", value: formatSync(perfil.ultimaSincronizacion) },
                        {
                          label: "Firma digital",
                          value: perfil.firmaDigital,
                          highlight: perfil.firmaDigital?.startsWith("Válida"),
                        },
                        {
                          label: "WhatsApp",
                          value: waEstadoLabel,
                          highlight: whatsappInfo?.estado === "CONECTADO",
                        },
                        { label: "Número WhatsApp", value: whatsappInfo?.numero || "No configurado" },
                      ].map((f) => (
                        <div key={f.label} className="min-w-0 space-y-0.5">
                          <dt className="text-xs text-brand-gray-600">
                            {f.label}
                          </dt>
                          <dd
                            className={`break-words text-sm font-semibold ${
                              f.highlight ? "text-success" : "text-brand-gray-800"
                            }`}
                          >
                            {f.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </section>

                {/* FIRMA DIGITAL / CERTIFICADO .P12 */}
                <section className="bg-white border border-brand-gray-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between">
                    <div>
                      <h2 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider flex items-center gap-2">
                        <FileCheck2 className="w-4 h-4 text-brand-red" />
                        Firma Electrónica (.p12)
                      </h2>
                      <p className="text-[11px] text-brand-gray-500 mt-0.5">
                        Certificado digital para firmado de facturas y notas de crédito electrónicas.
                      </p>
                    </div>
                  </div>

                  <div className="p-5">
                    {certResult?.success ? (
                      <div className="flex flex-col gap-3">
                        <div className="bg-success-pale border border-success-light/40 text-success rounded-xl p-3.5 text-xs font-semibold flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                          <span>
                            Certificado válido · Vence:{" "}
                            {new Date(certResult.data.validation.expiryDate).toLocaleDateString("es-EC")}{" "}
                            ({certResult.data.validation.daysUntilExpiry} días restantes)
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setShowCertUpload(false);
                            setCertFile(null);
                            setCertPassword("");
                            setCertResult(null);
                          }}
                          className="text-xs text-brand-red font-semibold hover:underline self-start px-0"
                        >
                          Subir otro certificado .p12
                        </Button>
                      </div>
                    ) : perfil?.firmaDigital && !perfil.firmaDigital.includes("No registrada") ? (
                      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-4">
                        <div className="flex items-center gap-3">
                          <ShieldCheck aria-hidden className={`size-5 shrink-0 ${perfil.firmaDigital.startsWith("Válida") ? "text-success" : "text-amber-700"}`} />
                          <div>
                            <p className="text-xs font-bold text-brand-gray-800">{perfil.firmaDigital}</p>
                            <p className="text-[11px] text-brand-gray-500 font-medium">
                              {perfil.firmaDigital.startsWith("Válida")
                                ? "Disponible para firmar comprobantes."
                                : "Reemplaza el certificado para volver a firmar."}
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setShowCertUpload(true)}
                          className="bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl"
                        >
                          Reemplazar archivo .p12
                        </Button>
                      </div>
                    ) : !showCertUpload ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setShowCertUpload(true)}
                        className="bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                      >
                        <Upload className="w-4 h-4" />
                        Subir certificado .p12
                      </Button>
                    ) : null}

                    {showCertUpload && (
                      <div className="flex flex-col gap-4 mt-3 p-4.5 bg-brand-gray-50 rounded-2xl border border-brand-gray-200">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-bold text-brand-gray-800">Cargar nuevo archivo .p12</h4>
                          <button
                            type="button"
                            aria-label="Cerrar carga del certificado"
                            onClick={() => {
                              setShowCertUpload(false);
                              setCertFile(null);
                              setCertPassword("");
                              setCertRuc("");
                              setCertResult(null);
                            }}
                            className="text-brand-gray-400 hover:text-brand-gray-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label htmlFor="config-cert-ruc" className="mb-1 block text-xs font-semibold text-brand-gray-700">
                              Vincular a RUC
                            </label>
                            <select
                              id="config-cert-ruc"
                              value={certRuc || activeRuc || perfil?.ruc || ""}
                              onChange={(e) => setCertRuc(e.target.value)}
                              className="w-full bg-white border border-brand-gray-200 rounded-xl p-2.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium"
                            >
                              <option value="" disabled>
                                Seleccionar RUC...
                              </option>
                              {emisores.map((em) => (
                                <option key={em.ruc} value={em.ruc}>
                                  {em.ruc} — {em.razonSocial}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label htmlFor="config-cert-password" className="mb-1 block text-xs font-semibold text-brand-gray-700">
                              Contraseña de la firma
                            </label>
                            <Input
                              id="config-cert-password"
                              type="password"
                              placeholder="Clave del certificado"
                              value={certPassword}
                              onChange={(e) => setCertPassword(e.target.value)}
                              className="bg-white text-xs"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="config-cert-file" className="mb-1 block text-xs font-semibold text-brand-gray-700">
                            Archivo digital (.p12)
                          </label>
                          <Input
                            id="config-cert-file"
                            type="file"
                            accept=".p12"
                            onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                            className="bg-white text-xs file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-1 file:text-xs file:font-semibold file:bg-brand-red file:text-white hover:file:bg-brand-red-bright cursor-pointer"
                          />
                        </div>

                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <Button
                            type="button"
                            onClick={async () => {
                              const rucFinal = certRuc || activeRuc || perfil?.ruc || "";
                              if (!certFile || !certPassword) {
                                toast.error("Selecciona un archivo .p12 y escribe la contraseña");
                                return;
                              }
                              if (!rucFinal) {
                                toast.error("Selecciona el RUC al que vincular el certificado");
                                return;
                              }
                              setUploadingCert(true);
                              setCertResult(null);
                              try {
                                const fd = new FormData();
                                fd.append("cert", certFile);
                                fd.append("password", certPassword);
                                fd.append("ruc", rucFinal);
                                const res = await sriClient.uploadCertificado(fd);
                                setCertResult(res);
                                if (res.success) {
                                  toast.success("Certificado validado y vinculado al RUC " + rucFinal);
                                  setShowCertUpload(false);
                                  await loadConfig();
                                } else {
                                  toast.error(res.message || "Error al subir certificado");
                                }
                              } catch (err: any) {
                                toast.error(err.message || "Error al subir certificado");
                              } finally {
                                setUploadingCert(false);
                              }
                            }}
                            disabled={uploadingCert}
                            className="bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold px-4 py-2 rounded-xl"
                          >
                            {uploadingCert ? "Validando..." : "Subir y Validar"}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setShowCertUpload(false);
                              setCertFile(null);
                              setCertPassword("");
                              setCertRuc("");
                              setCertResult(null);
                            }}
                            className="text-xs font-semibold rounded-xl"
                          >
                            Cancelar
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>

                {/* ACCIONES RÁPIDAS */}
                {user && user.rol !== "USER" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleTestSriConnection}
                      disabled={testingConnection}
                      className="bg-white hover:bg-brand-gray-50 text-brand-gray-800 text-xs font-semibold py-3 h-auto rounded-2xl border border-brand-gray-200 flex items-center justify-center gap-2 shadow-2xs"
                    >
                      <Zap className="w-4 h-4 text-amber-500 shrink-0" />
                      {testingConnection ? "Probando..." : "Probar Conexión SRI"}
                    </Button>
                    <Link
                      href="/documentos"
                      className={buttonVariants({
                        variant: "outline",
                        className:
                          "bg-white hover:bg-brand-gray-50 text-brand-gray-800 text-xs font-semibold py-3 h-auto rounded-2xl border border-brand-gray-200 flex items-center justify-center gap-2 shadow-2xs",
                      })}
                    >
                      <RefreshCw className="w-4 h-4 text-brand-sky shrink-0" />
                      Documentos / Descarga SRI
                    </Link>
                  </div>
                )}
                  </>
                ) : !canManageUsers && (
                  <EmptyState
                    className="rounded-xl border border-brand-gray-200 bg-white"
                    icon={<Building2 aria-hidden className="size-5" />}
                    title="No tienes un emisor activo"
                    description="Pide a un administrador que te asigne un RUC para consultar el perfil del contribuyente."
                  />
                )}

                {/* EMPRESAS / RUCS VINCULADOS */}
                {canManageUsers && (
                  <section className="bg-white border border-brand-gray-200 rounded-2xl overflow-hidden shadow-2xs">
                    <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h2 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-brand-red" />
                          RUC vinculados
                        </h2>
                        <p className="text-[11px] text-brand-gray-500 mt-0.5">
                          Administra tus cuentas del portal SRI conectadas en el sistema.
                        </p>
                      </div>
                      {!vincularOpen && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => setVincularOpen(true)}
                          className="bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          Vincular RUC
                        </Button>
                      )}
                    </div>

                    <div className="p-5 flex flex-col gap-3">
                      {vincularOpen && (
                        <div className="border border-brand-red/30 bg-brand-red-subtle/50 rounded-2xl p-4.5 mb-2 shadow-2xs">
                          <div className="flex items-center justify-between mb-3">
                            <h3 className="text-xs font-bold text-brand-gray-800">
                              Vincular nueva empresa del SRI
                            </h3>
                            <button
                              type="button"
                              aria-label="Cerrar formulario de vinculación"
                              onClick={() => setVincularOpen(false)}
                              className="text-brand-gray-400 hover:text-brand-gray-700"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <VincularSriForm
                            onCancel={() => setVincularOpen(false)}
                            onSuccess={async () => {
                              setVincularOpen(false);
                              await refreshSriStatus();
                              await loadConfig();
                            }}
                          />
                        </div>
                      )}

                      {emisores.length === 0 ? (
                        <EmptyState
                          icon={<Building2 className="w-5 h-5" />}
                          title="Aún no hay RUC vinculados"
                          description="Vincula el primer RUC para habilitar el perfil tributario y la firma electrónica."
                          compact
                        />
                      ) : (
                        <div className="grid gap-3">
                          {emisores.map((e) => (
                            <div
                              key={e.ruc}
                              className={`flex flex-wrap items-center justify-between gap-3 p-4 border rounded-2xl transition-colors ${
                                e.ruc === activeRuc
                                  ? "border-brand-red bg-brand-red-subtle/40 shadow-2xs"
                                  : "border-brand-gray-200 bg-white hover:border-brand-gray-300"
                              }`}
                            >
                              <div className="flex items-center gap-3.5 min-w-0">
                                <div className="w-10 h-10 bg-brand-gray-100 rounded-xl flex items-center justify-center text-brand-gray-600 shadow-2xs shrink-0 font-bold text-xs">
                                  <Building2 className="w-5 h-5" />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-brand-gray-900 flex items-center gap-2 flex-wrap">
                                    <span className="truncate max-w-[240px]">{e.razonSocial}</span>
                                    {e.ruc === activeRuc && (
                                      <span className="bg-success-pale text-success text-[10px] font-bold rounded-full px-2 py-0.5 shrink-0">
                                        Activo
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-brand-gray-500 font-mono mt-0.5">
                                    RUC: {e.ruc} · Ambiente: {e.ambiente}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {e.ruc !== activeRuc && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setActiveRuc(e.ruc)}
                                    className="text-xs font-semibold rounded-xl"
                                  >
                                    Seleccionar
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleDisconnectRuc(e.ruc)}
                                  className="text-xs font-semibold rounded-xl"
                                >
                                  Desconectar
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* TAB CLIENTES / USUARIOS */}
            {activeTab === "clientes" && (
              <div className="flex flex-col gap-6">
                <section className="bg-white border border-brand-gray-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="px-5 py-4 border-b border-brand-gray-100 flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h2 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider flex items-center gap-2">
                        <Users className="w-4 h-4 text-brand-red" />
                        Cuentas de acceso
                      </h2>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setClientNombre("");
                        setClientEmail("");
                        setClientPassword("");
                        setClientRuc(emisores[0]?.ruc || "");
                        setClientRol("USER");
                        setIsCreateModalOpen(true);
                      }}
                      className="bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Agregar usuario
                    </Button>
                  </div>

                  <div className="p-5 flex flex-col gap-4">
                    <ListToolbar
                      search={userSearch}
                      onSearchChange={setUserSearch}
                      placeholder="Buscar por nombre, correo o RUC..."
                      view={userView}
                      onViewChange={setUserView}
                    />
                    {loadingClientes ? (
                      <TableSkeleton rows={5} columns={6} />
                    ) : errorClientes ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                        <p role="alert">No se pudo cargar la lista de usuarios.</p>
                        <Button type="button" variant="outline" size="sm" onClick={() => void loadClientes()}>Reintentar</Button>
                      </div>
                    ) : clientes.length === 0 ? (
                      <EmptyState
                        icon={<Users className="w-5 h-5" />}
                        title="No hay usuarios registrados en tu oficina contable."
                        compact
                      />
                    ) : clientesVisibles.length === 0 ? (
                      <p className="text-sm text-brand-gray-400">Ningún resultado para la búsqueda.</p>
                    ) : userView === "lista" ? (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="pb-3 font-semibold text-xs">Usuario</TableHead>
                              <TableHead className="pb-3 font-semibold text-xs">Correo</TableHead>
                              <TableHead className="pb-3 font-semibold text-xs">Rol</TableHead>
                              <TableHead className="pb-3 font-semibold text-xs">Empresa / RUC Asociado</TableHead>
                              <TableHead className="pb-3 font-semibold text-xs">Estado</TableHead>
                              <TableHead className="pb-3 font-semibold text-xs text-right">Acciones</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody className="divide-y divide-brand-gray-100">
                            {clientesVisibles.map((c) => (
                              <TableRow key={c.id}>
                                <TableCell className="py-3.5 font-bold text-xs text-brand-gray-800">
                                  <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 bg-brand-gray-100 rounded-full flex items-center justify-center text-brand-gray-500 shadow-2xs font-bold text-xs shrink-0">
                                      <User className="w-4 h-4" />
                                    </div>
                                    <span>{c.nombre}</span>
                                  </div>
                                </TableCell>
                                <TableCell className="py-3.5 text-xs text-brand-gray-600 font-medium">
                                  {c.email}
                                </TableCell>
                                <TableCell className="py-3.5">
                                  <Badge
                                    className={`font-semibold text-[10px] px-2 py-0.5 ${
                                      c.rol === "ADMIN"
                                        ? "bg-sky-100 text-brand-sky"
                                        : "bg-brand-gray-100 text-brand-gray-700"
                                    }`}
                                  >
                                    {c.rol === "ADMIN" ? "Administrador" : "Cliente"}
                                  </Badge>
                                </TableCell>
                                <TableCell className="py-3.5">
                                  {c.rol === "ADMIN" ? (
                                    <span className="text-brand-gray-400 text-xs italic">
                                      Acceso Global
                                    </span>
                                  ) : (
                                    <select
                                      value={c.ruc || ""}
                                      onChange={(e) => handleUpdateClientRuc(c.id, e.target.value)}
                                      className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl px-2.5 py-1.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium"
                                    >
                                      <option value="">Desasociado (Ninguno)</option>
                                      {emisores.map((e) => (
                                        <option key={e.ruc} value={e.ruc}>
                                          {e.razonSocial}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </TableCell>
                                <TableCell className="py-3.5">
                                  <button
                                    onClick={() => handleToggleClientStatus(c.id, c.activo)}
                                    className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer ${
                                      c.activo ? "bg-success" : "bg-brand-gray-200"
                                    }`}
                                  >
                                    <div
                                      className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${
                                        c.activo ? "left-[18px]" : "left-0.5"
                                      }`}
                                    />
                                  </button>
                                </TableCell>
                                <TableCell className="py-3.5 text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenEditModal(c)}
                                      className="text-xs font-semibold rounded-lg text-brand-red hover:text-brand-red-bright hover:bg-brand-red-subtle"
                                    >
                                      <Edit className="w-3.5 h-3.5" />
                                      Editar
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleDeleteClient(c.id, c.nombre)}
                                      className="text-xs font-semibold rounded-lg text-brand-red hover:bg-brand-red-subtle border-brand-red-pale"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      Eliminar
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    ) : (
                      <RecordGrid>
                        {clientesVisibles.map((c) => (
                          <RecordCard
                            key={c.id}
                            title={c.nombre || "Usuario"}
                            subtitle={c.email}
                            fields={[
                              { label: "Rol", value: c.rol === "ADMIN" ? "Administrador" : "Cliente" },
                              {
                                label: "Empresa / RUC",
                                value:
                                  c.rol === "ADMIN"
                                    ? "Acceso Global"
                                    : c.ruc || "Desasociado",
                              },
                              { label: "Estado", value: c.activo ? "Activo" : "Inactivo" },
                            ]}
                            actions={
                              <>
                                {c.rol !== "ADMIN" && (
                                  <select
                                    value={c.ruc || ""}
                                    onChange={(e) => handleUpdateClientRuc(c.id, e.target.value)}
                                    className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl px-2.5 py-1.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium max-w-full"
                                    aria-label="Empresa asociada"
                                  >
                                    <option value="">Desasociado (Ninguno)</option>
                                    {emisores.map((e) => (
                                      <option key={e.ruc} value={e.ruc}>
                                        {e.razonSocial}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <button
                                  onClick={() => handleToggleClientStatus(c.id, c.activo)}
                                  className={`relative w-9 h-5 rounded-full transition-colors shrink-0 cursor-pointer ${
                                    c.activo ? "bg-success" : "bg-brand-gray-200"
                                  }`}
                                  aria-label={c.activo ? "Desactivar usuario" : "Activar usuario"}
                                >
                                  <div
                                    className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${
                                      c.activo ? "left-[18px]" : "left-0.5"
                                    }`}
                                  />
                                </button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenEditModal(c)}
                                  className="text-xs font-semibold rounded-lg text-brand-red hover:text-brand-red-bright hover:bg-brand-red-subtle"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                  Editar
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleDeleteClient(c.id, c.nombre)}
                                  className="text-xs font-semibold rounded-lg text-brand-red hover:bg-brand-red-subtle border-brand-red-pale"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Eliminar
                                </Button>
                              </>
                            }
                          />
                        ))}
                      </RecordGrid>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* TAB NOTIFICACIONES */}
            {activeTab === "notificaciones" && !perfil && (
              <EmptyState
                className="rounded-xl border border-brand-gray-200 bg-white"
                icon={<Bell aria-hidden className="size-5" />}
                title="Las notificaciones requieren un emisor"
                description={canManageUsers ? "Vincula un RUC antes de activar los avisos." : "Pide a un administrador que te asigne un RUC para configurar los avisos."}
                action={canManageUsers && <Link href={configTabHref("general")} className={buttonVariants({ variant: "outline" })}>Ir a Empresa y SRI</Link>}
              />
            )}
            {activeTab === "notificaciones" && perfil && (
              <section className="bg-white border border-brand-gray-200 rounded-2xl overflow-hidden shadow-2xs">
                <div className="px-5 py-4 border-b border-brand-gray-100">
                  <h2 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider flex items-center gap-2">
                    <Bell className="w-4 h-4 text-brand-red" />
                    Canales de Notificación
                  </h2>
                  <p className="text-[11px] text-brand-gray-500 mt-0.5 font-medium">
                    Los cambios se guardan al activar o desactivar un canal.
                  </p>
                </div>

                <div className="p-5 flex flex-col divide-y divide-brand-gray-100">
                  {[
                    {
                      label: "Notificaciones en App",
                      desc: "Alertas y notificaciones internas del sistema",
                      icon: <Smartphone className="w-5 h-5 text-brand-red shrink-0" />,
                      state: appNotif,
                      toggle: (v: boolean) => {
                        setAppNotif(v);
                        savePrefs({ notifDocumentos: v }, () => setAppNotif(!v));
                      },
                    },
                    {
                      label: "Notificaciones por Email",
                      desc: emailDisponible
                        ? "Avisos al correo del administrador de la cuenta"
                        : "Este canal aún no está disponible",
                      icon: <Mail className={`w-5 h-5 shrink-0 ${emailDisponible ? "text-brand-sky" : "text-brand-gray-400"}`} />,
                      state: emailNotif,
                      toggle: (v: boolean) => {
                        setEmailNotif(v);
                        savePrefs({ notifEmail: v }, () => setEmailNotif(!v));
                      },
                      disabled: !emailDisponible,
                    },
                    {
                      label: "Notificaciones por WhatsApp",
                      desc: whatsappPermitido
                        ? whatsappInfo?.estado === "CONECTADO"
                          ? `Avisos al ${whatsappInfo.numero}`
                          : "Escanea el código QR en Móvil y WhatsApp"
                        : "ATI Básico no incluye notificaciones por WhatsApp",
                      icon: <MessageSquare className="w-5 h-5 text-success shrink-0" />,
                      state: whatsappPermitido && whatsappNotif,
                      disabled: !whatsappPermitido,
                      toggle: (v: boolean) => {
                        setWhatsappNotif(v);
                        savePrefs({ notifGeneracion: v }, () => setWhatsappNotif(!v));
                      },
                    },
                  ].map((item) => (
                    <div key={item.label} className="flex items-center justify-between py-4 gap-4">
                      <div className="flex items-center gap-3">
                        <span className="shrink-0">{item.icon}</span>
                        <div>
                          <p className="text-xs font-bold text-brand-gray-800">{item.label}</p>
                          <p className="text-[11px] text-brand-gray-500 font-medium">{item.desc}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => !item.disabled && item.toggle(!item.state)}
                        disabled={item.disabled}
                        type="button"
                        role="switch"
                        aria-checked={item.state}
                        aria-label={item.label}
                        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${
                          item.disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                        } ${item.state ? "bg-success" : "bg-brand-gray-200"}`}
                      >
                        <div
                          className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-all ${
                            item.state ? "left-[22px]" : "left-0.5"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* TAB INTEGRACIONES */}
            {activeTab === "integraciones" && (
              <WhatsAppMobilePanel key={activeRuc ?? "sin-ruc"} permitido={whatsappPermitido} onChange={loadConfig} />
            )}

            {/* TAB IA */}
            {activeTab === "ia" && (
              <section className="bg-white border border-brand-gray-200 rounded-2xl p-5 shadow-2xs">
                <IaConfigPanel key={user?.tenantId} />
              </section>
            )}

            {/* TAB DESARROLLO */}
            {activeTab === "desarrollo" && (
              <section className="bg-white border border-brand-gray-200 rounded-2xl p-5 shadow-2xs">
                <ProxyConfigPanel gestionarPool={user?.rol === "SUPERADMIN"} />
              </section>
            )}
          </>
        )}
          </section>
        </div>
      </main>

      {/* Modal de Creación de Cliente */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-brand-gray-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex justify-between items-center">
              <h3 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider">
                Agregar Usuario Cliente
              </h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="text-brand-gray-400 hover:text-brand-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateClient} className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Nombre Completo
                </label>
                <Input
                  type="text"
                  required
                  value={clientNombre}
                  onChange={(e) => setClientNombre(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="ej. Juan Pérez"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Correo Electrónico
                </label>
                <Input
                  type="email"
                  required
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="cliente@correo.com"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Contraseña de Acceso
                </label>
                <Input
                  type="password"
                  required
                  value={clientPassword}
                  onChange={(e) => setClientPassword(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="Mínimo 6 caracteres"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Empresa / RUC Asignado
                </label>
                <select
                  value={clientRuc}
                  onChange={(e) => setClientRuc(e.target.value)}
                  className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-2.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium"
                >
                  <option value="">Ninguno (sin acceso a SRI)</option>
                  {emisores.map((e) => (
                    <option key={e.ruc} value={e.ruc}>
                      {e.razonSocial} ({e.ruc})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Rol de Usuario
                </label>
                <select
                  value={clientRol}
                  onChange={(e) => setClientRol(e.target.value)}
                  className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-2.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium"
                >
                  <option value="USER">Cliente (Restringido)</option>
                  <option value="ADMIN">Administrador (Contador)</option>
                </select>
              </div>

              <div className="flex gap-2.5 mt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 text-xs font-semibold rounded-xl"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submittingClient}
                  className="flex-1 bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl"
                >
                  {submittingClient ? "Guardando..." : "Crear Usuario"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edición de Usuario */}
      {isEditModalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-brand-gray-200 shadow-2xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-5 py-4 border-b border-brand-gray-100 flex justify-between items-center">
              <h3 className="text-xs font-bold text-brand-gray-800 uppercase tracking-wider">
                Editar Usuario
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="text-brand-gray-400 hover:text-brand-gray-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateClient} className="p-5 flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Nombre Completo
                </label>
                <Input
                  type="text"
                  required
                  value={editNombre}
                  onChange={(e) => setEditNombre(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="ej. Juan Pérez"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Correo Electrónico
                </label>
                <Input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="cliente@correo.com"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Nueva Contraseña (opcional)
                </label>
                <Input
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  className="bg-brand-gray-50 text-xs"
                  placeholder="Dejar en blanco para conservar contraseña"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Empresa / RUC Asignado
                </label>
                <select
                  disabled={editRol === "ADMIN"}
                  value={editRol === "ADMIN" ? "" : editRuc}
                  onChange={(e) => setEditRuc(e.target.value)}
                  className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-2.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer disabled:opacity-50 font-medium"
                >
                  <option value="">Ninguno (sin acceso a SRI)</option>
                  {emisores.map((e) => (
                    <option key={e.ruc} value={e.ruc}>
                      {e.razonSocial} ({e.ruc})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-brand-gray-500 uppercase tracking-wider">
                  Rol del Usuario
                </label>
                <select
                  value={editRol}
                  onChange={(e) => setEditRol(e.target.value)}
                  className="bg-brand-gray-50 border border-brand-gray-200 rounded-xl p-2.5 text-xs text-brand-gray-800 focus:border-brand-red outline-none cursor-pointer font-medium"
                >
                  <option value="USER">Cliente (Restringido)</option>
                  <option value="ADMIN">Administrador (Contador)</option>
                </select>
              </div>

              <div className="flex gap-2.5 mt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 text-xs font-semibold rounded-xl"
                  onClick={() => setIsEditModalOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={submittingEdit}
                  className="flex-1 bg-brand-red hover:bg-brand-red-mid text-white text-xs font-semibold rounded-xl"
                >
                  {submittingEdit ? "Guardando..." : "Guardar Cambios"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={showRucDisconnectConfirm}
        title="Desvincular RUC"
        message={`¿Estás seguro de que deseas desvincular el RUC ${rucToDisconnect || ""}? Esto desactivará la sincronización.`}
        confirmLabel="Desvincular"
        variant="danger"
        onConfirm={confirmDisconnectRuc}
        onCancel={() => {
          setShowRucDisconnectConfirm(false);
          setRucToDisconnect(null);
        }}
      />

      <ConfirmDialog
        open={showDeleteClientConfirm}
        title="Eliminar Usuario"
        message={`¿Estás seguro de que deseas eliminar al usuario cliente "${clientToDeleteName || ""}"?`}
        confirmLabel="Eliminar"
        variant="danger"
        onConfirm={confirmDeleteClient}
        onCancel={() => {
          setShowDeleteClientConfirm(false);
          setClientToDeleteId(null);
          setClientToDeleteName(null);
        }}
      />
    </>
  );
}

export default function ConfiguracionPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center text-xs text-brand-gray-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand-red" />
          <span>Cargando configuración…</span>
        </div>
      }
    >
      <ConfiguracionContent />
    </Suspense>
  );
}
