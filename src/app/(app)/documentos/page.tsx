"use client";

import dynamic from "next/dynamic";
import { Suspense, useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Topbar from "@/components/layout/Topbar";
import {
  DateRange,
  filterByDateRange,
  formatDateRangeLabel,
  COMPROBANTES_PERIOD_LIST_LIMIT,
  getDefaultDateRange,
  toDateRangeParams,
} from "@/components/DateRangeFilter";
import { sriClient, Comprobante } from "@/lib/sriClient";
import { downloadComprobantePng } from "@/lib/documentos-png";
import TablePaginator, { DEFAULT_PAGE_SIZE } from "@/components/TablePaginator";
import Dialog from "@/components/ui/Dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import XmlImportZone from "@/components/XmlImportZone";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge, statusLabel } from "@/components/ui/StatusBadge";
import { PageHeader } from "@/components/ui/PageHeader";
import { FranjaCifras } from "@/components/ui/FranjaCifras";
import ListaComprobantes from "@/components/documentos/ListaComprobantes";
import { ViewModeToggle } from "@/components/lists/ListToolbar";
import { formatCount, formatCurrency } from "@/lib/chartTheme";
import { ChevronDown, CirclePlus, Copy, Download, FileText, RefreshCw, TriangleAlert } from "lucide-react";
import DocumentosFilters, {
  PeriodoSelector,
  type DocumentosEstadoFilter,
  type DocumentosViewFilter,
} from "@/components/documentos/DocumentosFilters";
import ConnectorGuideDialog from "@/components/documentos/ConnectorGuideDialog";
import { RecordCard, RecordGrid } from "@/components/lists/RecordGrid";
import { useViewMode } from "@/components/lists/useViewMode";
import { TIPO_DESC } from "@/components/documentos/constants";
import { contraparte, detalleSinAutorizar, esEnEspera, esNoAutorizado, fechaEmision, numeroComprobante, resumirDocumentos, tipoComprobante } from "@/lib/documentos-resumen";

import { apiFetch } from "@/lib/apiFetch";
import { generateExcelReport } from "@/lib/excel-export";
import { buildScrapePayloadForClave } from "@/lib/sri-scrape-from-clave";
import {
  buildFilterScrapePayload,
  planDocumentosFilterSync,
  shouldSyncDocumentosFilter,
  type FilterScrapeJob,
} from "@/lib/documentos-filter-sync";

const SyncProgressDialog = dynamic(
  () => import("@/components/modals/SyncProgressDialog"),
  { ssr: false }
);

import type { SyncResultSummary } from "@/components/modals/SyncProgressDialog";
import { PLAN_UNICO } from "@/lib/plan-unico";

const accion = "min-h-11 gap-2 px-4 text-sm font-semibold";

/** Tope de documentos en pantalla; por encima se avisa que el listado está incompleto. */
const MAX_DOCUMENTOS = 10000;

type ResultadoSync =
  | { tipo: "encolado"; jobId: string }
  | { tipo: "en-curso" | "cancelado" | "sin-respuesta" }
  | { tipo: "error"; mensaje: string; aviso: boolean };

/** Pide al SRI los comprobantes del filtro. `cancelado` corta si el filtro cambió mientras tanto. */
async function pedirSincronizacion(
  filtro: { ruc: string; from: string; to: string; view: DocumentosViewFilter },
  cancelado: () => boolean
): Promise<ResultadoSync> {
  const token = localStorage.getItem("sri_access_token");
  const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const cancelar = (jobId: string) => apiFetch("/api/sri/scraping", {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify({ jobId }),
  });

  const listRes = await apiFetch("/api/sri/scraping", { headers: authHeaders });
  if (cancelado()) return { tipo: "cancelado" };
  if (!listRes.ok) return { tipo: "sin-respuesta" };
  const listed = await listRes.json().catch(() => ({}));
  const plan = planDocumentosFilterSync((listed.jobs || []) as FilterScrapeJob[], filtro);
  if (cancelado()) return { tipo: "cancelado" };
  if (!plan.enqueue) return { tipo: "en-curso" };

  for (const jobId of plan.cancelIds) {
    if (cancelado()) return { tipo: "cancelado" };
    await cancelar(jobId);
  }
  if (cancelado()) return { tipo: "cancelado" };

  const res = await apiFetch("/api/sri/scraping", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authHeaders },
    body: JSON.stringify(buildFilterScrapePayload(filtro)),
  });
  const created = await res.json().catch(() => ({}));
  if (cancelado()) {
    if (created.jobId) await cancelar(created.jobId);
    return { tipo: "cancelado" };
  }
  if (!res.ok || !created.jobId) {
    return {
      tipo: "error",
      mensaje: created.error || created.message || "No se pudo sincronizar el período con el SRI",
      // Falta la clave del SRI: es un aviso, no un error del usuario.
      aviso: res.status === 400,
    };
  }
  return { tipo: "encolado", jobId: String(created.jobId) };
}

const esFecha = (valor: string | null): valor is string => /^\d{4}-\d{2}-\d{2}$/.test(valor ?? "");

function Documentos() {
  const router = useRouter();
  // La barra superior y los avisos de Inicio enlazan aquí con ?estado=.
  const params = useSearchParams();
  const estadoUrl = params.get("estado");
  const desdeUrl = params.get("desde");
  const hastaUrl = params.get("hasta");
  const soloEnEspera = estadoUrl === "EN_PROCESO";
  const { user, hasModule, hasSriLinked, activeRuc, refreshSriStatus, isLoading: authLoading } = useAuth();
  const puedeEditar = user?.rol !== "CONTADOR_EXA_ATI";
  const puedeSincronizar = puedeEditar && user?.planCodigo !== PLAN_UNICO.codigo;
  const [search, setSearch] = useState("");
  const [viewFilter, setViewFilter] = useState<DocumentosViewFilter>("todos");
  const [estadoFilter, setEstadoFilter] = useState<DocumentosEstadoFilter>("todos");
  const [sincronizando, setSincronizando] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [displayMode, setDisplayMode] = useViewMode("documentos");
  const [realDocs, setRealDocs] = useState<Comprobante[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const cargaRef = useRef(0);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<Comprobante | null>(null);
  const [certWarning, setCertWarning] = useState<string | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showConnectorGuide, setShowConnectorGuide] = useState(false);
  const [showSyncResult, setShowSyncResult] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResultSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [downloadingClave, setDownloadingClave] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<DateRange>({ from: "", to: "" });
  const [isClient, setIsClient] = useState(false);
  const prevActiveJobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    // Los que esperan al SRI pueden ser de cualquier mes: ese aviso cuenta todos.
    setDateRange(
      soloEnEspera
        ? { from: "", to: "" }
        : esFecha(desdeUrl) && esFecha(hastaUrl)
          ? { from: desdeUrl, to: hastaUrl }
          : getDefaultDateRange()
    );
    setEstadoFilter(soloEnEspera ? "espera" : estadoUrl === "NO_AUTORIZADO" ? "no-autorizados" : "todos");
    setIsClient(true);
  }, [soloEnEspera, estadoUrl, desdeUrl, hastaUrl]);

  useEffect(() => {
    if (authLoading) return;
    void refreshSriStatus();
  }, [authLoading, refreshSriStatus]);
  const [totalEnPeriodo, setTotalEnPeriodo] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [activeJobs, setActiveJobs] = useState<
    { id: string; status: string; progress_message?: string; fecha_desde?: string; fecha_hasta?: string }[]
  >([]);


  const loadRealDocuments = async (range: DateRange = dateRange) => {
    const carga = ++cargaRef.current;
    const vigente = () => carga === cargaRef.current;
    try {
      setIsLoading(true);
      setLoadError(null);
      const docs: Comprobante[] = [];
      let total = 0;
      for (let pagina = 1; docs.length < MAX_DOCUMENTOS; pagina++) {
        const res = await sriClient.getComprobantes({
          limit: COMPROBANTES_PERIOD_LIST_LIMIT,
          page: pagina,
          ...toDateRangeParams(range),
        });
        // Si el filtro cambió mientras tanto, esta respuesta ya no corresponde a lo que se ve.
        if (!vigente()) return;
        if (!res?.data) throw new Error(res?.message || "El servidor no devolvió los comprobantes.");
        docs.push(...res.data);
        total = res.meta?.total ?? docs.length;
        if (res.data.length === 0 || docs.length >= total) break;
      }
      setRealDocs(docs);
      setTotalEnPeriodo(total);

      void sriClient.getSyncStatus()
        .then((res) => { if (vigente()) setLastSyncAt(res?.lastSyncAt ?? null); })
        .catch(() => undefined);

      // Consultar validez de firma
      try {
        const emisorRes = await sriClient.getEmisor();
        if (!vigente()) return;
        if (!emisorRes?.emisor?.certificadoExpiracion) setCertWarning(null);
        if (emisorRes.success && emisorRes.emisor.certificadoExpiracion) {
          const expDate = new Date(emisorRes.emisor.certificadoExpiracion);
          const now = new Date();
          const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
          
          if (diffDays < 0) {
            setCertWarning(`Tu firma electrónica expiró hace ${Math.abs(diffDays)} días (fecha: ${expDate.toLocaleDateString()}). Por favor, renuévala.`);
          } else if (diffDays <= 30) {
            setCertWarning(`Tu firma electrónica vencerá en ${diffDays} días (fecha: ${expDate.toLocaleDateString()}). Renuévala pronto para evitar interrupciones.`);
          } else {
            setCertWarning(null);
          }
        }
      } catch (err) {
        console.error("Error al obtener fecha de firma:", err);
      }
    } catch (err) {
      if (!vigente()) return;
      setRealDocs([]);
      setTotalEnPeriodo(null);
      setLoadError(err instanceof Error ? err.message : "Revisa tu conexión y vuelve a intentarlo.");
    } finally {
      if (vigente()) setIsLoading(false);
    }
  };

  const handleImportXmls = async (files: FileList) => {
    setImporting(true);
    setImportError(null);
    try {
      const xmls: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type === "text/xml" || file.name.toLowerCase().endsWith(".xml")) {
          const text = await file.text();
          xmls.push(text);
        }
      }

      if (xmls.length === 0) {
        throw new Error("No se seleccionaron archivos XML válidos.");
      }

      const res = await sriClient.importXmls(xmls);
      if (res.success) {
        const fallos = res.errorsCount > 0 ? ` ${res.errorsCount} no se pudieron importar.` : "";
        if (res.importedCount > 0) toast.success(`Comprobantes importados: ${res.importedCount}.${fallos}`);
        else toast.error("No se importó ningún comprobante. Revisa el detalle.");
        if (res.sync) {
          setSyncResult(res.sync);
          setShowSyncResult(true);
        }
        if (res.errors && res.errors.length > 0) {
          setImportError(res.errors.map((e: any) => `Archivo ${e.index + 1}: ${e.message}`).join("\n"));
        }
        await loadRealDocuments();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al procesar la importación";
      setImportError(msg);
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const handleRetryPending = async () => {
    setRetrying(true);
    try {
      const res = await sriClient.retryPending();
      if (res.success) {
        toast.success(`Consulta al SRI finalizada: ${res.authorizedCount} de ${res.processed} comprobantes pendientes quedaron autorizados.`);
        await loadRealDocuments();
      }
    } catch (err: unknown) {
      toast.error("Error al consultar los pendientes: " + (err instanceof Error ? err.message : "Error desconocido"));
    } finally {
      setRetrying(false);
    }
  };

  const handleCategorize = async (claveAcceso: string, newCategory: string) => {
    try {
      const res = await sriClient.categorizeComprobante(claveAcceso, newCategory);
      if (res.success) {
        setRealDocs(prev => prev.map(doc => doc.claveAcceso === claveAcceso ? { ...doc, categoria: newCategory } : doc));
        if (selectedDoc && selectedDoc.claveAcceso === claveAcceso) {
          setSelectedDoc(prev => prev ? { ...prev, categoria: newCategory } : null);
        }
      }
    } catch (err: unknown) {
      toast.error("Error al actualizar la categoría: " + (err instanceof Error ? err.message : "Error"));
    }
  };

  const enqueueScrapeForXml = async (doc: Comprobante): Promise<string | null> => {
    if (!activeRuc) {
      throw new Error("No hay RUC activo vinculado al SRI para descargar el XML.");
    }
    const esEmitido = doc.emisor?.ruc === activeRuc;
    const payload = buildScrapePayloadForClave({
      claveAcceso: doc.claveAcceso,
      rucPortal: activeRuc,
      esEmitido,
    });
    if (!payload) {
      throw new Error("No se pudo armar la descarga del SRI desde la clave de acceso.");
    }

    const token = localStorage.getItem("sri_access_token");
    const res = await apiFetch("/api/sri/scraping", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.jobId) {
      throw new Error(data.error || data.message || "No se pudo encolar la descarga del SRI");
    }
    return String(data.jobId);
  };

  const handleDownloadXml = async (doc: Comprobante) => {
    try {
      setDownloadingClave(`xml:${doc.claveAcceso}`);
      const token = localStorage.getItem('sri_access_token');
      const response = await apiFetch(`/api/sri/comprobantes/${doc.claveAcceso}/xml`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => null);
        let msg = "No se pudo obtener el XML";
        if (errBody) {
          try { const j = JSON.parse(errBody); if (j.message) msg = j.message; } catch {}
        }
        const missingXml = /XML no disponible|No se encontró el XML/i.test(msg);
        if (missingXml && puedeSincronizar) {
          const jobId = await enqueueScrapeForXml(doc);
          toast.info(
            `XML no local. Se encoló la descarga del SRI${jobId ? ` (job ${jobId})` : ""}. Cuando termine, vuelve a descargar.`
          );
          return;
        }
        throw new Error(msg);
      }
      const xmlText = await response.text();
      const blob = new Blob([xmlText], { type: "application/xml" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${doc.claveAcceso}.xml`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error("Error al descargar XML: " + (err instanceof Error ? err.message : "Error"));
    } finally {
      setDownloadingClave(null);
    }
  };

  const handleDownloadPdf = async (doc: Comprobante) => {
    const downloadOnce = async () => {
      const token = localStorage.getItem('sri_access_token');
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 45000);
      try {
        const response = await apiFetch(`/api/sri/comprobantes/${doc.claveAcceso}/pdf`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        if (!response.ok) {
          const errBody = await response.text().catch(() => null);
          let msg = "No se pudo obtener el PDF";
          if (errBody) {
            try { const j = JSON.parse(errBody); if (j.message) msg = j.message; } catch {}
          }
          throw new Error(msg);
        }
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ride_${doc.claveAcceso}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      setDownloadingClave(`pdf:${doc.claveAcceso}`);
      try {
        await downloadOnce();
        return;
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : "";
        const missingXml = /No se encontró el XML|XML no disponible/i.test(msg);
        if (!missingXml || !puedeSincronizar) throw firstErr;

        const jobId = await enqueueScrapeForXml(doc);
        toast.info(
          `Sin XML local para el RIDE. Se encoló la descarga del portal SRI${jobId ? ` (job ${jobId})` : ""}. Al terminar, vuelve a pulsar RIDE PDF.`
        );
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.error("La generación del RIDE tardó demasiado. Verifica que el XML esté disponible.");
      } else {
        toast.error("Error al descargar PDF: " + (err instanceof Error ? err.message : "Error"));
      }
    } finally {
      setDownloadingClave(null);
    }
  };

  const handleDownloadPng = (doc: Comprobante) => {
    try {
      downloadComprobantePng(doc, { activeRuc });
    } catch (err: unknown) {
      toast.error("Error al generar imagen PNG: " + (err instanceof Error ? err.message : "Error"));
    }
  };

  const handleDownloadCsv = (doc: Comprobante) => {
    try {
      const tipoLabel = TIPO_DESC[doc.tipoComprobante] || doc.tipoComprobante;
      const isDocVenta = doc.emisor?.ruc === activeRuc;
      const partnerLabel = isDocVenta ? "Receptor" : "Emisor";
      const partnerName = isDocVenta ? doc.receptorRazonSocial : (doc.emisor?.razonSocial || "—");
      const partnerIdent = isDocVenta ? doc.receptorIdentificacion : (doc.emisor?.ruc || "—");

      const headers = [
        "Clave de Acceso",
        "Tipo",
        "Serie",
        "Secuencial",
        "Fecha Emision",
        "Estado",
        "Subtotal",
        "IVA",
        "Total",
        `${partnerLabel} Razon Social`,
        `${partnerLabel} Identificacion`,
        "Nro Autorizacion",
        "Fecha Autorizacion",
        "Categoria"
      ];

      const row = [
        `="${doc.claveAcceso}"`,
        tipoLabel,
        doc.serie || "—",
        `="${doc.secuencial || "—"}"`,
        doc.fechaEmision ? new Date(doc.fechaEmision).toLocaleDateString('es-EC') : "—",
        doc.estado,
        (doc.subtotal || 0).toFixed(2),
        (doc.totalIva || 0).toFixed(2),
        (doc.importeTotal || 0).toFixed(2),
        partnerName,
        `="${partnerIdent}"`,
        `="${doc.numeroAutorizacion || '—'}"`,
        doc.fechaAutorizacion ? new Date(doc.fechaAutorizacion).toLocaleDateString('es-EC') : "—",
        (doc as any).categoria || "Otros"
      ];

      const csvContent = "\uFEFF" + [
        headers.join(";"),
        row.map(val => `"${String(val ?? "—").replace(/"/g, '""')}"`).join(";")
      ].join("\n");

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `comprobante_${doc.claveAcceso}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error("Error al exportar CSV: " + (err instanceof Error ? err.message : "Error"));
    }
  };

  const handleExportAllCsv = async () => {
    try {
      if (filteredDocs.length === 0) {
        toast.warning("No hay comprobantes para exportar.");
        return;
      }

      await generateExcelReport({
        title: "Reporte General de Comprobantes Electrónicos SRI",
        subtitle: `RUC Emisor: ${activeRuc || "General"} · Registros: ${filteredDocs.length}`,
        filename: `Reporte_Comprobantes_${new Date().toISOString().slice(0, 10)}.xlsx`,
        columns: [
          { header: "Tipo", key: "tipo", width: 12 },
          { header: "Razon Social Emisor/Receptor", key: "partnerName", width: 35 },
          { header: "RUC / Identificación", key: "partnerIdent", width: 18 },
          { header: "Serie", key: "serie", width: 12 },
          { header: "Secuencial", key: "secuencial", width: 22 },
          { header: "Fecha Emisión", key: "fecha", width: 15 },
          { header: "Subtotal", key: "subtotal", width: 15, numFmt: "#,##0.00" },
          { header: "IVA", key: "iva", width: 13, numFmt: "#,##0.00" },
          { header: "Total ($)", key: "total", width: 15, numFmt: "#,##0.00" },
          { header: "Estado SRI", key: "estado", width: 16 },
          { header: "Categoría", key: "categoria", width: 18 },
        ],
        data: filteredDocs.map((doc) => {
          const isDocVenta = doc.emisor?.ruc === activeRuc;
          const partnerName = isDocVenta
            ? doc.receptorRazonSocial
            : doc.emisor?.razonSocial || "—";
          const partnerIdent = isDocVenta
            ? doc.receptorIdentificacion
            : doc.emisor?.ruc || "—";
          const tipoLabel = TIPO_DESC[doc.tipoComprobante] || doc.tipoComprobante;

          return {
            tipo: tipoLabel,
            partnerName,
            partnerIdent,
            serie: doc.serie || "—",
            secuencial: doc.secuencial || "—",
            fecha: doc.fechaEmision
              ? new Date(doc.fechaEmision).toLocaleDateString("es-EC")
              : "—",
            subtotal: doc.subtotal || 0,
            iva: doc.totalIva || 0,
            total: doc.importeTotal || 0,
            estado: doc.estado,
            categoria: (doc as any).categoria || "Otros",
          };
        }),
      });

      toast.success("Reporte Excel descargado correctamente");
    } catch (err: any) {
      toast.error("Error al exportar reporte: " + (err instanceof Error ? err.message : "Error"));
    }
  };

  const agregarTrabajo = (id: string, from: string, to: string) =>
    setActiveJobs((prev) => prev.some((job) => job.id === id)
      ? prev
      : [...prev, { id, status: "PENDING", fecha_desde: from, fecha_hasta: to }]);

  const sincronizarAhora = async () => {
    const { from, to } = dateRange;
    if (!activeRuc) return;
    if (!shouldSyncDocumentosFilter(from, to)) {
      toast.info("Elige un período con fecha de inicio y de fin para sincronizar con el SRI.", { id: "sync-sri" });
      return;
    }
    setSincronizando(true);
    try {
      const res = await pedirSincronizacion({ ruc: activeRuc, from, to, view: viewFilter }, () => false);
      if (res.tipo === "encolado") {
        agregarTrabajo(res.jobId, from, to);
        toast.success("Descarga del SRI en cola. Los comprobantes nuevos aparecerán al terminar.", { id: "sync-sri" });
      } else if (res.tipo === "en-curso") {
        toast.info("Ya hay una descarga en curso para este período.", { id: "sync-sri" });
      } else if (res.tipo === "error") {
        (res.aviso ? toast.info : toast.error)(res.mensaje, { id: "sync-sri" });
      } else {
        toast.error("No se pudo consultar la sincronización. Inténtalo de nuevo.", { id: "sync-sri" });
      }
    } catch {
      toast.error("No se pudo sincronizar. Revisa tu conexión e inténtalo de nuevo.", { id: "sync-sri" });
    } finally {
      setSincronizando(false);
    }
  };

  // Lista lo ya guardado y, si hay fechas, sincroniza con el portal lo que falte.
  useEffect(() => {
    if (isClient && hasSriLinked && activeRuc) {
      void loadRealDocuments(dateRange);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange, hasSriLinked, activeRuc, isClient]);

  useEffect(() => {
    if (!puedeSincronizar || !isClient || !hasSriLinked || !activeRuc) return;
    if (!shouldSyncDocumentosFilter(dateRange.from, dateRange.to)) return;

    const ruc = activeRuc;
    const from = dateRange.from;
    const to = dateRange.to;
    const view = viewFilter;
    let stale = false;

    const timer = window.setTimeout(() => {
      void (async () => {
        const res = await pedirSincronizacion({ ruc, from, to, view }, () => stale);
        if (res.tipo === "error") {
          (res.aviso ? toast.info : toast.error)(res.mensaje, { id: "sync-sri" });
        } else if (res.tipo === "encolado") agregarTrabajo(res.jobId, from, to);
      })();
    }, 600);

    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [puedeSincronizar, isClient, hasSriLinked, activeRuc, dateRange.from, dateRange.to, viewFilter]);

  useEffect(() => {
    if (!puedeSincronizar || !isClient || !hasSriLinked) return;

    const pollJobs = async () => {
      try {
        const token = localStorage.getItem("sri_access_token");
        const res = await apiFetch("/api/sri/scraping", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) return;
        const data = await res.json();
        const allJobs = (data.jobs || []) as {
          id: string | number;
          status?: string;
          progress_message?: string;
          fecha_desde?: string;
          fecha_hasta?: string;
        }[];
        const jobs = allJobs
          .filter((j) => j.status === "PENDING" || j.status === "PROCESSING")
          .map((j) => ({
            id: String(j.id),
            status: j.status || "PENDING",
            progress_message: j.progress_message,
            fecha_desde: j.fecha_desde,
            fecha_hasta: j.fecha_hasta,
          }));

        const nextIds = new Set(jobs.map((j) => j.id));
        const prevIds = prevActiveJobIdsRef.current;
        const finishedIds = [...prevIds].filter((id) => !nextIds.has(id));
        prevActiveJobIdsRef.current = nextIds;
        setActiveJobs(jobs);

        const completed = finishedIds.some((id) =>
          allJobs.some((j) => String(j.id) === id && j.status === "COMPLETED")
        );
        if (completed) {
          void loadRealDocuments(dateRange);
          toast.success("Descarga SRI finalizada: documentos sincronizados en el listado.");
        }
        const fallido = allJobs.find((j) => finishedIds.includes(String(j.id)) && ["ERROR", "FAILED"].includes(j.status || ""));
        if (fallido) {
          toast.error(`La descarga del SRI no terminó.${fallido.progress_message ? ` ${fallido.progress_message}` : ""}`);
        }
      } catch {
        /* ignore polling errors */
      }
    };

    pollJobs();
    const interval = setInterval(pollJobs, 5000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puedeSincronizar, isClient, hasSriLinked, dateRange.from, dateRange.to]);

  const cancelScrapingJob = async (jobId: string) => {
    try {
      const token = localStorage.getItem("sri_access_token");
      const res = await apiFetch("/api/sri/scraping", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ jobId }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || "Trabajo cancelado");
        setActiveJobs((prev) => prev.filter((j) => j.id !== jobId));
      } else {
        toast.error(data.error || "No se pudo cancelar el trabajo");
      }
    } catch {
      toast.error("Error al cancelar el trabajo");
    }
  };

  useEffect(() => {
    setPage(1);
  }, [search, viewFilter, estadoFilter, dateRange, pageSize]);

  // Filter logic — por fecha de emisión del comprobante
  const docsInRange = filterByDateRange(realDocs, (doc) => doc.fechaEmision, dateRange);

  const filteredDocs = docsInRange.filter((doc) => {
    const prov = doc.emisor?.ruc === activeRuc
      ? (doc.receptorRazonSocial || "")
      : (doc.emisor?.razonSocial || "");
    const num = `${numeroComprobante(doc)} ${doc.serie || ""}-${doc.secuencial || ""} ${doc.claveAcceso || ""}`;
    const rucStr = doc.emisor?.ruc === activeRuc
      ? (doc.receptorIdentificacion || "")
      : (doc.emisor?.ruc || "");
    const matchesSearch =
      prov.toLowerCase().includes(search.toLowerCase()) ||
      num.toLowerCase().includes(search.toLowerCase()) ||
      rucStr.toLowerCase().includes(search.toLowerCase());

    const isEmitido = doc.emisor?.ruc === activeRuc;
    const isRecibido = doc.emisor?.ruc !== activeRuc;
    const isRetencion = doc.tipoComprobante === "07";

    let matchesView = true;
    if (viewFilter === "emitidos") matchesView = isEmitido;
    else if (viewFilter === "recibidos") matchesView = isRecibido;
    else if (viewFilter === "retenciones") matchesView = isRetencion;

    const matchesEstado =
      estadoFilter === "todos" ||
      (estadoFilter === "autorizados" && doc.estado === "AUTORIZADO") ||
      (estadoFilter === "espera" && esEnEspera(doc.estado)) ||
      (estadoFilter === "no-autorizados" && esNoAutorizado(doc.estado));

    return matchesSearch && matchesView && matchesEstado;
  });

  const totalFiltered = filteredDocs.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedDocs = filteredDocs.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  // Stats from real data (filtradas por fecha de emisión)
  const totalDocs = totalEnPeriodo ?? docsInRange.length;
  const listaTruncada = totalEnPeriodo != null && docsInRange.length < totalEnPeriodo;
  const {
    compras: totalCompras,
    ventas: totalVentas,
    retenciones: totalRetenciones,
    noAutorizados,
  } = resumirDocumentos(docsInRange, activeRuc);

  const sinAutorizar = detalleSinAutorizar(docsInRange);
  const facturasEmitidas = docsInRange.filter((d) => d.tipoComprobante === "01" && d.emisor?.ruc === activeRuc).length;
  const facturasRecibidas = docsInRange.filter((d) => d.tipoComprobante === "01" && d.emisor?.ruc !== activeRuc).length;
  const montoRetenciones = docsInRange.reduce((suma, d) => suma + (d.tipoComprobante === "07" ? d.importeTotal || 0 : 0), 0);
  const facturas = (n: number) => `${formatCount(n)} ${n === 1 ? "factura" : "facturas"}`;
  const hayFiltros = Boolean(search) || viewFilter !== "todos" || estadoFilter !== "todos";
  const periodo = dateRange.from || dateRange.to ? `en ${formatDateRangeLabel(dateRange)}` : "de todas las fechas";
  const puedeEmitir = puedeEditar && hasModule("emitir");
  const abrirDetalle = (doc: Comprobante) => setSelectedDoc(doc);

  return (
    <>
      <Topbar title="Documentos" hideTitle lastSyncAt={lastSyncAt} />

      {certWarning && (
        <div className="px-3 pt-4 md:px-4 lg:px-5">
          <div className="ui-banner-warning flex items-start gap-2.5 text-sm">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>{certWarning}</p>
          </div>
        </div>
      )}

      {activeJobs.length > 0 && (
        <div className="flex flex-col gap-2 px-3 pt-4 md:px-4 lg:px-5">
          {activeJobs.map((job) => (
            <div
              key={job.id}
              className="ui-banner-info flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="font-bold text-info">
                  Descarga SRI en curso · {job.status === "PENDING" ? "En cola" : "Procesando"}
                </p>
                <p className="text-info truncate mt-0.5">
                  {job.fecha_desde && job.fecha_hasta
                    ? `${job.fecha_desde} → ${job.fecha_hasta}`
                    : "Listando y sincronizando comprobantes"}
                  {job.progress_message ? ` · ${job.progress_message}` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 h-7 text-[11px]"
                onClick={() => cancelScrapingJob(job.id)}
              >
                Cancelar
              </Button>
            </div>
          ))}
        </div>
      )}

      {authLoading || !isClient ? (
        <div className="ui-page flex-1 text-brand-gray-800 select-none">
          <div className="flex flex-col items-center justify-center py-16 gap-3 text-brand-gray-600">
            <svg className="animate-spin w-8 h-8" fill="none" viewBox="0 0 24 24" aria-hidden>
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
            </svg>
            <span className="text-sm font-medium">Verificando vínculo SRI…</span>
          </div>
        </div>
      ) : hasSriLinked && !activeRuc ? (
        <div className="ui-page flex-1 text-brand-gray-800 select-none">
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="w-14 h-14 rounded-full bg-brand-amber/10 flex items-center justify-center">
              <svg width="28" height="28" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" className="text-brand-amber">
                <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 21v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21m0 0h4.5V3.545M12.75 21h7.5V10.75M2.25 21h1.5m18 0h-18M2.25 9l4.5-1.636M18.75 3l-1.5.545m0 6.205l3 1m1.5.5l-1.5-.5M6.75 7.364V3h-3v18m3-13.636l10.5-3.819" />
              </svg>
            </div>
            <div className="text-center max-w-md">
              <p className="text-sm font-bold text-brand-gray-700">Selecciona una empresa</p>
              <p className="text-xs text-brand-gray-600 mt-1">Usa el selector de empresa de la barra superior para elegir un RUC y ver sus comprobantes.</p>
            </div>
          </div>
        </div>
      ) : (
      <div className="ui-page flex-1 text-brand-gray-800">
        <PageHeader
          title="Documentos"
          className="sm:items-center [&_h1]:text-[1.75rem] [&_h1]:leading-tight [&_h1]:font-semibold [&_h1]:text-brand-gray-900"
          description={hasSriLinked && !isLoading && !loadError
            ? `${formatCount(totalDocs)} ${totalDocs === 1 ? "comprobante" : "comprobantes"} ${periodo}`
            : undefined}
          actions={
            <div className="flex flex-wrap gap-2.5">
              <PeriodoSelector value={dateRange} onChange={setDateRange} />
              {puedeEditar && !hasSriLinked && (
                <Link href="/configuracion?vincular=true" className={cn(buttonVariants({ variant: "outline", className: accion }))}>Vincular SRI</Link>
              )}
              {puedeSincronizar && hasSriLinked && (
                <Button type="button" variant="outline" className={accion} disabled={sincronizando} onClick={() => void sincronizarAhora()}>
                  <RefreshCw aria-hidden className={`size-[17px] ${sincronizando || activeJobs.length > 0 ? "motion-safe:animate-spin" : ""}`} />
                  <span className="max-sm:sr-only">{sincronizando ? "Sincronizando…" : "Sincronizar con el SRI"}</span>
                </Button>
              )}
              {puedeEmitir && (
                <Link href="/emitir" className={cn(buttonVariants({ className: `${accion} max-md:hidden` }))}><CirclePlus aria-hidden className="size-[17px]" /> Emitir</Link>
              )}
            </div>
          }
        />

        {hasSriLinked && !loadError && (
          <FranjaCifras soloDosEnMovil label={`Resumen ${periodo}`} cifras={[
            { label: "Ventas", value: formatCurrency(totalVentas), detail: facturas(facturasEmitidas) },
            { label: "Compras", value: formatCurrency(totalCompras), detail: facturas(facturasRecibidas) },
            { label: "Retenciones", value: formatCount(totalRetenciones), detail: formatCurrency(montoRetenciones) },
            { label: "Sin autorizar", value: formatCount(noAutorizados), detail: sinAutorizar.texto },
          ]} />
        )}

        <DocumentosFilters
          search={search}
          onSearchChange={setSearch}
          viewFilter={viewFilter}
          onViewFilterChange={setViewFilter}
          estado={estadoFilter}
          onEstadoChange={setEstadoFilter}
        >
          {hasSriLinked && (
            <>
              <Button type="button" variant="outline" className={accion} onClick={handleExportAllCsv}>
                <Download aria-hidden className="size-[17px]" /> <span className="max-sm:sr-only">Exportar</span>
              </Button>
              {(puedeEditar || puedeSincronizar) && (
                <details className="group/more relative">
                  <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-lg border border-brand-gray-200 bg-card px-4 text-sm font-semibold text-brand-gray-900 hover:bg-brand-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento [&::-webkit-details-marker]:hidden">
                    Más
                    <ChevronDown aria-hidden className="size-4 text-brand-gray-600 transition-transform duration-150 group-open/more:rotate-180" />
                  </summary>
                  <div
                    className="absolute right-0 z-20 mt-1.5 flex w-64 flex-col gap-0.5 rounded-xl border border-brand-gray-200 bg-popover p-1.5 shadow-lg"
                    onClick={(e) => {
                      const root = e.currentTarget.parentElement as HTMLDetailsElement | null;
                      if (root) root.open = false;
                    }}
                  >
                    {puedeEditar && (
                      <Button type="button" variant="ghost" className="min-h-10 justify-start" onClick={() => setShowImportModal(true)}>
                        Importar archivos XML
                      </Button>
                    )}
                    {puedeSincronizar && (
                      <Button type="button" variant="ghost" className="min-h-10 justify-start" onClick={() => setShowConnectorGuide(true)}>
                        Cómo conectar el SRI
                      </Button>
                    )}
                    {puedeEditar && realDocs.some((d) => esEnEspera(d.estado)) && (
                      <Button type="button" variant="ghost" className="min-h-10 justify-start" onClick={handleRetryPending} disabled={retrying}>
                        Consultar pendientes en el SRI
                      </Button>
                    )}
                  </div>
                </details>
              )}
            </>
          )}
          {/* En el teléfono solo aparece si quedó guardada la cuadrícula, para poder volver a la lista. */}
          <div className={displayMode === "lista" ? "max-sm:hidden" : undefined}><ViewModeToggle view={displayMode} onViewChange={setDisplayMode} /></div>
        </DocumentosFilters>

        {listaTruncada && (
          <div className="ui-banner-info">
            Mostrando {docsInRange.length} de {totalEnPeriodo} documentos del período. Los totales y el Excel
            incluyen solo los mostrados: reduce el rango de fechas para verlos todos.
          </div>
        )}

        {soloEnEspera && (
          <div className="ui-banner-info flex flex-wrap items-center justify-between gap-2">
            <span>Mostrando solo los comprobantes que esperan respuesta del SRI, de todas las fechas.</span>
            <Button type="button" variant="outline" size="sm" onClick={() => router.replace("/documentos")}>
              Ver todos los documentos
            </Button>
          </div>
        )}

        {/* DOCUMENTS TABLE */}
        <div className="overflow-hidden border-y border-brand-gray-200 bg-card max-md:-mx-3 md:rounded-xl md:border-x">
          <div className="w-full">
            {isLoading || authLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3 text-brand-gray-600">
                <svg className="animate-spin w-8 h-8" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                </svg>
                <span className="text-sm font-medium">
                  {authLoading ? "Verificando vínculo SRI…" : "Cargando comprobantes..."}
                </span>
              </div>
            ) : !hasSriLinked ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="Vincula tu cuenta del SRI"
                description="Configura tu RUC y contraseña del SRI para ver comprobantes"
                action={
                  <Link href="/configuracion?vincular=true" className={cn(buttonVariants({ variant: "default", className: "px-5" }))}>
                    Vincular SRI
                  </Link>
                }
              />
            ) : loadError ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No se pudieron cargar los comprobantes"
                description={loadError}
                action={
                  <Button type="button" onClick={() => void loadRealDocuments(dateRange)}>
                    Volver a cargar
                  </Button>
                }
              />
            ) : filteredDocs.length === 0 ? (
              <EmptyState
                icon={<FileText className="w-5 h-5" />}
                title="No se encontraron comprobantes"
                description={
                  hayFiltros && docsInRange.length > 0
                    ? "Ningún comprobante del período coincide con la búsqueda y los filtros elegidos."
                    : activeJobs.length > 0
                      ? "Sincronizando este período con el SRI. Los comprobantes nuevos aparecerán al terminar."
                      : dateRange.from && dateRange.to
                        ? "No hay comprobantes en este período."
                        : "Elige un rango de fechas para sincronizar con el SRI los comprobantes que falten."
                }
                action={hayFiltros && docsInRange.length > 0 ? (
                  <Button type="button" variant="outline" className={accion} onClick={() => { setSearch(""); setViewFilter("todos"); setEstadoFilter("todos"); }}>
                    Quitar filtros
                  </Button>
                ) : undefined}
                compact
              />
            ) : displayMode === "cuadricula" ? (
              <div className="p-3">
                <RecordGrid>
                  {paginatedDocs.map((doc, idx) => {
                    return (
                      <RecordCard
                        key={doc.claveAcceso || idx}
                        title={contraparte(doc, activeRuc).nombre}
                        subtitle={`${tipoComprobante(doc)} · ${numeroComprobante(doc)}`}
                        fields={[
                          { label: "Emisión", value: fechaEmision(doc) },
                          { label: "Estado", value: statusLabel(doc.estado || "PENDIENTE") },
                          { label: "Total", value: formatCurrency(doc.importeTotal || 0) },
                          { label: "IVA", value: formatCurrency(doc.totalIva || 0) },
                        ]}
                        actions={
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(event) => {
                                event.currentTarget.focus();
                                setSelectedDoc(doc);
                              }}
                            >
                              Ver
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={downloadingClave === `pdf:${doc.claveAcceso}`}
                              onClick={() => handleDownloadPdf(doc)}
                            >
                              PDF
                            </Button>
                          </>
                        }
                      />
                    );
                  })}
                </RecordGrid>
              </div>
            ) : (
              <ListaComprobantes
                docs={paginatedDocs}
                activeRuc={activeRuc}
                onOpen={abrirDetalle}
                acciones={(doc) => (["pdf", "xml"] as const).map((tipo) => (
                  <Button
                    key={tipo}
                    type="button"
                    variant="outline"
                    className="min-h-9 px-2.5 text-[13px] font-semibold"
                    disabled={downloadingClave === `${tipo}:${doc.claveAcceso}`}
                    onClick={() => void (tipo === "pdf" ? handleDownloadPdf(doc) : handleDownloadXml(doc))}
                    aria-label={`Descargar ${tipo.toUpperCase()} de ${numeroComprobante(doc)}`}
                  >
                    {tipo.toUpperCase()}
                  </Button>
                ))}
              />
            )}
          </div>

          {hasSriLinked && !isLoading && filteredDocs.length > 0 && (
            <TablePaginator
              page={safePage}
              pageSize={pageSize}
              totalItems={totalFiltered}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </div>

      </div>
      )}

      <Dialog
        open={selectedDoc !== null}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc ? contraparte(selectedDoc, activeRuc).nombre : "Comprobante"}
        size="lg"
        panelClassName="max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain wrap-break-word"
      >
        {selectedDoc && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-brand-gray-900">
                {tipoComprobante(selectedDoc)} <span className="font-mono text-[13px] font-normal text-brand-gray-600">{numeroComprobante(selectedDoc)}</span>
              </span>
              <StatusBadge estado={selectedDoc.estado || 'PENDIENTE'} className="font-semibold" />
            </div>

            <div className="flex flex-col gap-4">
              {/* Info grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { label: "Clave de acceso", value: selectedDoc.claveAcceso, mono: true },
                  { label: "Serie", value: selectedDoc.serie || "—" },
                  { label: "Secuencial", value: selectedDoc.secuencial || "—" },
                  { label: "Fecha de emisión", value: fechaEmision(selectedDoc) },
                  { label: "Emisor", value: [selectedDoc.emisor?.razonSocial, selectedDoc.emisor?.ruc].filter(Boolean).join(" · ") || "—" },
                  { label: "Receptor", value: [selectedDoc.receptorRazonSocial, selectedDoc.receptorIdentificacion].filter(Boolean).join(" · ") || "—" },
                  { label: "Número de autorización", value: selectedDoc.numeroAutorizacion || "—", mono: true },
                  { label: "Fecha de autorización", value: selectedDoc.fechaAutorizacion ? new Date(selectedDoc.fechaAutorizacion).toLocaleString('es-EC') : "—" },
                ].map(({ label, value, mono }) => (
                  <div key={label} className="bg-brand-gray-50 rounded-lg p-3">
                    <div className="text-xs text-brand-gray-600">{label}</div>
                    <div className={`text-[13px] font-medium text-brand-gray-900 mt-1 [overflow-wrap:anywhere] ${mono ? 'font-mono text-xs' : ''}`}>
                      {value}
                    </div>
                    {label === "Clave de acceso" && (
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-2 min-h-9 px-2.5 text-[13px]"
                        onClick={() => {
                          navigator.clipboard.writeText(selectedDoc.claveAcceso)
                            .then(() => toast.success("Clave de acceso copiada"))
                            .catch(() => toast.error("No se pudo copiar. Selecciona la clave y cópiala a mano."));
                        }}
                      >
                        <Copy aria-hidden /> Copiar clave
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              {/* Category selector for purchases */}
              {selectedDoc.emisor?.ruc !== activeRuc && (
                <label className="block bg-brand-gray-50 rounded-lg p-3">
                  <span className="block text-xs text-brand-gray-600">Categoría tributaria</span>
                  <select
                    className="w-full mt-1.5 p-2 bg-card border border-brand-gray-200 rounded-lg text-xs font-semibold text-brand-gray-800 cursor-pointer"
                    value={(selectedDoc as any).categoria || 'Otros'}
                    onChange={(e) => handleCategorize(selectedDoc.claveAcceso, e.target.value)}
                    disabled={!puedeEditar}
                  >
                    <option value="Alimentación">Alimentación</option>
                    <option value="Salud">Salud</option>
                    <option value="Educación">Educación</option>
                    <option value="Vivienda">Vivienda</option>
                    <option value="Vestimenta">Vestimenta</option>
                    <option value="Negocio/Servicios">Negocio/Servicios</option>
                    <option value="Otros">Otros</option>
                  </select>
                </label>
              )}

              {/* Related Documents */}
              {selectedDoc.documentosRelacionados && (
                <div className="bg-brand-gray-50 rounded-lg p-3">
                  <div className="text-xs text-brand-gray-600">Documentos relacionados</div>
                  <div className="text-xs font-semibold text-brand-gray-800 mt-1.5 leading-normal">
                    {selectedDoc.documentosRelacionados}
                  </div>
                </div>
              )}

              {/* Totals */}
              <div className="bg-brand-gray-50 rounded-lg p-4 flex flex-col gap-2">
                <div className="flex justify-between text-sm text-brand-gray-600">
                  <span>Subtotal sin impuesto</span>
                  <span className="font-semibold">{formatCurrency(selectedDoc.subtotal || 0)}</span>
                </div>
                <div className="flex justify-between text-sm text-brand-gray-600">
                  <span>IVA</span>
                  <span className="font-semibold">{formatCurrency(selectedDoc.totalIva || 0)}</span>
                </div>
                <div className="border-t border-brand-gray-200 pt-2 flex justify-between text-base font-semibold text-brand-gray-900 tabular-nums">
                  <span>Total</span>
                  <span>{formatCurrency(selectedDoc.importeTotal || 0)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3.5 border-t border-brand-gray-100 pt-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={downloadingClave === `xml:${selectedDoc.claveAcceso}`}
                  onClick={() => handleDownloadXml(selectedDoc)}
                >
                  XML Autorizado
                </Button>
                <Button
                  type="button"
                  disabled={downloadingClave === `pdf:${selectedDoc.claveAcceso}`}
                  onClick={() => handleDownloadPdf(selectedDoc)}
                >
                  {downloadingClave === `pdf:${selectedDoc.claveAcceso}` ? "Generando…" : "RIDE PDF"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDownloadPng(selectedDoc)}
                >
                  Imagen PNG
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDownloadCsv(selectedDoc)}
                >
                  Excel (CSV)
                </Button>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => setSelectedDoc(null)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      <SyncProgressDialog
        open={showSyncResult}
        onClose={() => setShowSyncResult(false)}
        result={syncResult}
        loading={false}
      />

      <ConnectorGuideDialog
        forceOpen={showConnectorGuide}
        onForceHandled={() => setShowConnectorGuide(false)}
      />

      <Dialog
        open={showImportModal}
        onClose={() => {
          setShowImportModal(false);
          setImportError(null);
        }}
        title="Importar Comprobantes XML"
        description="Arrastra y suelta tus archivos XML autorizados del SRI aquí, o haz clic para seleccionarlos."
        size="md"
      >
        <XmlImportZone
          loading={importing}
          onImport={async (files) => {
            await handleImportXmls(files);
          }}
        />

        {importError && (
          <div className="bg-brand-red-subtle border border-brand-red-pale rounded-lg p-3 text-xs text-acento font-semibold max-h-32 overflow-y-auto whitespace-pre-line leading-normal mt-3">
            {importError}
          </div>
        )}
      </Dialog>
    </>
  );
}

export default function DocumentosPage() {
  return (
    <Suspense>
      <Documentos />
    </Suspense>
  );
}
