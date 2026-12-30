"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, ArrowUpRight, Building2, CalendarDays, ChevronDown, Clock3, Download, FilePlus, MessageSquare, Receipt, Send, SlidersHorizontal } from "lucide-react";
import Topbar from "@/components/layout/Topbar";
import { formatDateRangeLabel, getQuickPeriods } from "@/components/DateRangeFilter";
import FlowComparisonChart from "@/components/charts/FlowComparisonChart";
import ExpenseCategoryChart from "@/components/charts/ExpenseCategoryChart";
import WeeklyActivityChart from "@/components/charts/WeeklyActivityChart";
import DocumentDistributionChart from "@/components/charts/DocumentDistributionChart";
import DashboardTour from "@/components/dashboard/DashboardTour";
import DashboardWidgets, { type DashboardWidget } from "@/components/dashboard/DashboardWidgets";
import { dashboardPlan } from "@/components/dashboard/dashboard-plan";
import { KpiCard } from "@/components/dashboard/StatCard";
import { useDashboardData } from "@/hooks/useDashboardData";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge, statusLabel } from "@/components/ui/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatCount, formatCurrency } from "@/lib/chartTheme";
import { isPlanBlocked } from "@/lib/subscription-access";
import { toast } from "sonner";

const documentTypes: Record<string, string> = { "01": "Factura", "04": "Nota de crédito", "05": "Nota de débito", "07": "Retención" };
const issueLinks = [
  { href: "/emitir?tipo=07", label: "Emitir retención" },
  { href: "/emitir?tipo=04", label: "Emitir nota de crédito" },
  { href: "/emitir?tipo=05", label: "Emitir nota de débito" },
];
const headerType = "[&_h1]:text-[1.75rem] [&_h1]:leading-tight [&_h1]:font-semibold sm:[&_h1]:text-[2rem]";
const controlSize = "min-h-10 px-3.5 text-sm font-semibold";
const disclosure = "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red [&::-webkit-details-marker]:hidden";

function DashboardSection({ title, children, action, description }: { title: string; children: ReactNode; action?: ReactNode; description?: string }) {
  return (
    <section className="min-w-0 rounded-xl border border-brand-gray-200 bg-white p-4 sm:p-5" aria-label={title}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div>
          <h2 className="text-base leading-6 font-semibold tracking-tight text-brand-gray-900 lg:text-lg">{title}</h2>
          {description && <p className="mt-0.5 text-sm leading-5 text-brand-gray-600">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function DashboardChartState({ loading, failed, children }: { loading: boolean; failed: boolean; children: ReactNode }) {
  if (loading) return <Skeleton className="h-52 rounded-lg" />;
  if (failed) return <p className="py-8 text-sm text-brand-gray-600">El gráfico estará disponible al cargar el período.</p>;
  return children;
}

export default function Dashboard() {
  const { activeRuc, isLoading, hasSriLinked, hasModule, user } = useAuth();
  const canManage = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const scope = JSON.stringify([user?.tenantId, user?.id, user?.planCodigo]);
  const showGuide = !isLoading && user && (user.rol === "SUPERADMIN" || !isPlanBlocked(user.planEstado));

  if (isLoading || !activeRuc) {
    return (
      <>
        <Topbar title="Dashboard" period="" />
        <main className="ui-page flex-1">
          <PageHeader title="Inicio" className={headerType}
            actions={showGuide && <DashboardTour key={scope} user={user} scope={scope} hasModule={hasModule} canManage={canManage} activeRuc={false} />} />
          {isLoading ? (
            <div role="status">
              <span className="sr-only">Cargando empresa activa…</span>
              <Skeleton className="h-28 rounded-xl" />
            </div>
          ) : (
            <EmptyState
              className="rounded-xl border border-brand-gray-200 bg-white"
              icon={<Building2 aria-hidden className="size-5" />}
              title={hasSriLinked ? "Selecciona una empresa" : "Aún no tienes un RUC activo"}
              description={hasSriLinked
                ? "Elige una empresa en el selector de la barra superior para abrir su resumen."
                : canManage ? "Vincula el RUC desde Configuración para consultar la actividad de la empresa."
                  : "Pide a un administrador que te asigne un RUC para consultar la actividad de tu empresa."}
              action={!hasSriLinked && canManage && hasModule("configuracion") && (
                <Link href="/configuracion" className={buttonVariants()}>Vincular RUC</Link>
              )}
            />
          )}
        </main>
      </>
    );
  }

  return <DashboardOverview key={`${scope}:${activeRuc}`} activeRuc={activeRuc} canManage={canManage} scope={scope} />;
}

function DashboardOverview({ activeRuc, canManage, scope }: { activeRuc: string; canManage: boolean; scope: string }) {
  const router = useRouter();
  const { hasModule, rucList, user } = useAuth();
  const plan = dashboardPlan(user, hasModule, canManage);
  const canIssue = canManage && hasModule("emitir");
  const canAsk = hasModule("chat");
  const showTax = hasModule("declaraciones") || hasModule("control-tributario");
  const documentsHref = hasModule("documentos") ? "/documentos" : hasModule("comprobantes") ? "/comprobantes" : null;
  const [periods] = useState(() => getQuickPeriods().filter(({ key }) => key === "cm" || key === "pm"));
  const [periodKey, setPeriodKey] = useState("cm");
  const period = periods.find(({ key }) => key === periodKey) ?? periods[0];
  const [chatQuery, setChatQuery] = useState("");
  const [editingWidgets, setEditingWidgets] = useState(false);
  const [exporting, setExporting] = useState(false);
  const dashboard = useDashboardData(activeRuc, period);
  const {
    loading, isConnected, loadError, certWarning, taxSummary, totalVentas,
    totalCompras, ventasCount, comprasCount, retencionesCount, noAuthCount,
    recentDocs, syncStatus, enProcesoCount, pprCount, weeklyTrend,
  } = dashboard;
  const company = dashboard.razonSocialEmisor || rucList.find(({ ruc }) => ruc === activeRuc)?.razonSocial;
  const formattedPeriod = formatDateRangeLabel(period);
  const lastSyncLabel = syncStatus?.lastSyncAt ? new Date(syncStatus.lastSyncAt).toLocaleString("es-EC", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  }) : null;
  const pending = (enProcesoCount ?? 0) + (pprCount ?? 0);
  const partialTotal = dashboard.totalCount !== null && dashboard.totalCount > dashboard.loadedCount ? dashboard.totalCount : null;
  const iva = taxSummary.ivaAPagar;
  const hasWeeklyActivity = weeklyTrend.some(({ ventas, compras }) => ventas || compras);

  function openAssistant(event: FormEvent) {
    event.preventDefault();
    const query = chatQuery.trim();
    if (query && canAsk) router.push(`/asistente?q=${encodeURIComponent(query)}`);
  }

  async function exportRecent() {
    setExporting(true);
    try {
      const { generateExcelReport } = await import("@/lib/excel-export");
      await generateExcelReport({
        title: "Comprobantes recientes",
        subtitle: `${company ?? activeRuc} · ${formattedPeriod}`,
        filename: `Comprobantes_SRI_${period.from}`,
        columns: [
          { header: "Tipo", key: "tipo", width: 21 },
          { header: "Cliente / proveedor", key: "nombre", width: 35 },
          { header: "Secuencial", key: "secuencial", width: 24 },
          { header: "Fecha de emisión", key: "fecha", width: 20 },
          { header: "Total (USD)", key: "monto", width: 16, numFmt: "#,##0.00" },
          { header: "Estado SRI", key: "estado", width: 18 },
        ],
        data: recentDocs.map((doc) => ({
          tipo: documentTypes[doc.tipoComprobante] ?? doc.tipoComprobante,
          nombre: doc.emisor?.ruc === activeRuc ? doc.receptorRazonSocial || "Consumidor final" : doc.emisor?.razonSocial || "Proveedor",
          secuencial: doc.secuencial || "—",
          fecha: doc.fechaEmision?.slice(0, 10) || "—",
          monto: doc.importeTotal,
          estado: statusLabel(doc.estado),
        })),
      });
    } catch {
      toast.error("No se pudo exportar el archivo. Inténtalo de nuevo.");
    } finally {
      setExporting(false);
    }
  }

  const widgets: DashboardWidget[] = [];
  if (plan.links.length) widgets.push({
    id: "accesos", title: "Accesos rápidos",
    content: (
      <DashboardSection title="Accesos rápidos">
        <ul className="grid gap-2 sm:grid-cols-2">
          {plan.links.slice(0, 6).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-11 items-center gap-2 rounded-lg border border-brand-gray-200 px-3 py-2 text-sm font-medium hover:border-brand-red/40 hover:bg-brand-red-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red">
                <Icon className="size-4 shrink-0 text-brand-red" aria-hidden />
                <span className="min-w-0 flex-1">{label}</span>
                <ArrowUpRight className="size-3.5 shrink-0 text-brand-gray-600" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </DashboardSection>
    ),
  });
  if (plan.ati) widgets.push({
    id: "plan", title: "Cupos del plan",
    content: (
      <DashboardSection title="Cupos del plan" description={plan.name}>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-3 rounded-lg bg-brand-gray-50 px-3 py-2"><dt>Emisiones por mes</dt><dd className="font-semibold tabular-nums">{plan.ati.documentos}</dd></div>
          <div className="flex justify-between gap-3 rounded-lg bg-brand-gray-50 px-3 py-2"><dt>Notificaciones por WhatsApp al mes</dt><dd className="shrink-0 font-semibold tabular-nums">{plan.ati.whatsapp ? `${plan.ati.whatsapp} (${plan.ati.whatsappDiario} al día)` : "Sin cupo"}</dd></div>
        </dl>
      </DashboardSection>
    ),
  });
  widgets.push({
    id: "actividad", title: "Actividad por semana",
    content: (
      <DashboardSection title="Actividad por semana">
        {loading ? <Skeleton className="h-52 rounded-lg" /> : loadError
          ? <p className="py-8 text-sm text-brand-gray-600">El gráfico estará disponible al cargar el período.</p>
          : <>
              <WeeklyActivityChart data={weeklyTrend} />
              {hasWeeklyActivity && <details className="group mt-3 border-t border-brand-gray-200">
                <summary className={disclosure}>Ver cifras por semana <ChevronDown aria-hidden className="size-4 shrink-0 text-brand-gray-600 group-open:rotate-180" /></summary>
                <table className="mb-2 w-full text-[0.8125rem] leading-5 text-brand-gray-800">
                  <caption className="sr-only">Ventas y compras por semana</caption>
                  <thead><tr><th className="py-2 text-left" scope="col">Días del mes</th><th className="text-right" scope="col">Ventas</th><th className="text-right" scope="col">Compras</th></tr></thead>
                  <tbody>{weeklyTrend.map((week) => <tr key={week.periodo} className="border-t border-brand-gray-100">
                    <th scope="row" className="py-2 text-left font-medium">{week.periodo}</th>
                    <td className="pl-2 text-right tabular-nums [overflow-wrap:anywhere]">{formatCurrency(week.ventas)}</td>
                    <td className="pl-2 text-right tabular-nums [overflow-wrap:anywhere]">{formatCurrency(week.compras)}</td>
                  </tr>)}</tbody>
                </table>
              </details>}
            </>}
      </DashboardSection>
    ),
  });
  if (documentsHref) widgets.push({
    id: "documentos", title: "Comprobantes recientes",
    content: (
      <DashboardSection title="Comprobantes recientes" action={
        <div className="flex flex-wrap items-center gap-2">
          {recentDocs.length > 0 && (
            <Button variant="outline" className={controlSize} onClick={() => void exportRecent()} disabled={exporting}>
              <Download aria-hidden /> {exporting ? "Exportando…" : "Exportar Excel"}
            </Button>
          )}
          <Link href={documentsHref} className={buttonVariants({ variant: "ghost", className: controlSize })}>Ver documentos <ArrowRight aria-hidden /></Link>
        </div>
      }>
        {loading ? <Skeleton className="h-36 rounded-lg" /> : loadError ? (
          <p className="py-5 text-sm text-brand-gray-600">No se pudo cargar la actividad reciente.</p>
        ) : recentDocs.length === 0 ? (
          <EmptyState compact icon={<Receipt aria-hidden className="size-5" />} title="Sin comprobantes en este período" />
        ) : (
          <ul className="divide-y divide-brand-gray-100">
            {recentDocs.map((doc) => (
              <li key={doc.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,42%)] items-start gap-3 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,32%)] sm:gap-4">
                <div className="min-w-0">
                  <p className="text-sm leading-5 font-semibold text-brand-gray-900 [overflow-wrap:anywhere]">
                    {doc.emisor?.ruc === activeRuc ? doc.receptorRazonSocial || "Consumidor final" : doc.emisor?.razonSocial || "Proveedor"}
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-2 text-xs leading-5 text-brand-gray-600">
                    <span>{documentTypes[doc.tipoComprobante] ?? doc.tipoComprobante}</span>
                    {doc.secuencial && <span className="font-mono [overflow-wrap:anywhere]">{doc.secuencial}</span>}
                    {doc.fechaEmision && <time className="tabular-nums" dateTime={doc.fechaEmision.slice(0, 10)}>{doc.fechaEmision.slice(0, 10)}</time>}
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm leading-5 font-semibold text-brand-gray-900 tabular-nums [overflow-wrap:anywhere]">{formatCurrency(doc.importeTotal)}</p>
                  <StatusBadge estado={doc.estado} className="mt-1.5 max-w-full text-left leading-4 font-semibold whitespace-normal [overflow-wrap:anywhere]" />
                </div>
              </li>
            ))}
          </ul>
        )}
      </DashboardSection>
    ),
  });
  if (showTax) widgets.push({
    id: "iva", title: "IVA estimado",
    content: (
      <DashboardSection title="IVA estimado" description="Calculado sobre los comprobantes cargados del período.">
        {loading ? <Skeleton className="h-20 rounded-lg" /> : loadError
          ? <p className="text-sm text-brand-gray-600">Estimación no disponible.</p>
          : <>
              <p className="text-sm font-medium text-brand-gray-600">{iva > 0 ? "A pagar" : iva < 0 ? "Crédito" : "Sin saldo"}</p>
              <p className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-tight text-brand-gray-900 tabular-nums [overflow-wrap:anywhere]">{formatCurrency(Math.abs(iva))}</p>
              <dl className="mt-3 space-y-2 border-t border-brand-gray-200 pt-3 text-[0.8125rem] leading-5 text-brand-gray-700">
                <div className="flex justify-between gap-2"><dt>IVA de ventas</dt><dd className="tabular-nums">{formatCurrency(taxSummary.totalVentasIva)}</dd></div>
                <div className="flex justify-between gap-2"><dt>IVA de compras deducibles</dt><dd className="tabular-nums">{formatCurrency(taxSummary.totalComprasIva)}</dd></div>
              </dl>
            </>}
        <Link href={hasModule("control-tributario") ? "/control-tributario" : "/declaraciones"} className={buttonVariants({ variant: "outline", className: `mt-4 ${controlSize}` })}>Revisar IVA <ArrowRight aria-hidden /></Link>
      </DashboardSection>
    ),
  });
  if (canAsk) widgets.push({
    id: "asistente", title: "Asistente IA",
    content: (
      <DashboardSection title="Asistente IA">
        <form className="space-y-2" onSubmit={openAssistant}>
          <label htmlFor="dashboard-consulta" className="sr-only">Consulta para el asistente</label>
          <textarea id="dashboard-consulta" rows={2} value={chatQuery} maxLength={3000}
            onChange={(event) => setChatQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="¿Cuánto vendí este mes?"
            className="block w-full resize-y rounded-lg border border-brand-gray-300 bg-white px-3 py-2.5 text-base leading-6 text-brand-gray-900 placeholder:text-brand-gray-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-red sm:text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className={controlSize} disabled={!chatQuery.trim()}><Send aria-hidden /> Consultar</Button>
            <Link href="/asistente" className={buttonVariants({ variant: "ghost", className: controlSize })}><MessageSquare aria-hidden /> Abrir asistente</Link>
          </div>
        </form>
      </DashboardSection>
    ),
  });
  if (canIssue) widgets.push({
    id: "emitir", title: "Otras emisiones",
    content: (
      <DashboardSection title="Otras emisiones">
        <ul className="divide-y divide-brand-gray-100">
          {issueLinks.map(({ href, label }) => <li key={href}>
            <Link href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 text-sm font-medium text-brand-gray-800 hover:bg-brand-gray-50 hover:text-brand-red focus-visible:outline-2 focus-visible:outline-brand-red">
              {label}<ArrowRight aria-hidden className="size-4 shrink-0 text-brand-gray-600" />
            </Link>
          </li>)}
        </ul>
      </DashboardSection>
    ),
  });
  widgets.push(
    {
      id: "comparacion", title: "Comparación del período", visible: false,
      content: <DashboardSection title="Comparación del período">
        <DashboardChartState loading={loading} failed={loadError}><FlowComparisonChart ventas={totalVentas} compras={totalCompras} /></DashboardChartState>
      </DashboardSection>,
    },
    {
      id: "distribucion", title: "Distribución de comprobantes", visible: false,
      content: <DashboardSection title="Distribución de comprobantes">
        <DashboardChartState loading={loading} failed={loadError}>
          <DocumentDistributionChart ventas={ventasCount} compras={comprasCount} retenciones={retencionesCount}
            notasCredito={dashboard.notasCreditoCount} notasDebito={dashboard.notasDebitoCount} />
        </DashboardChartState>
      </DashboardSection>,
    },
    {
      id: "deducibles", title: "Compras deducibles", visible: false,
      content: <DashboardSection title="Compras deducibles">
        <DashboardChartState loading={loading} failed={loadError}><ExpenseCategoryChart categories={dashboard.categories} /></DashboardChartState>
      </DashboardSection>,
    },
  );
  const featuredWidget = user?.planCodigo === "ati-total" ? "asistente" : user?.planCodigo === "ati-basico" ? "actividad" : "accesos";
  const recommendedWidgets = widgets.filter(({ id }) => id === featuredWidget).concat(widgets.filter(({ id }) => id !== featuredWidget));

  return (
    <>
      <Topbar title="Dashboard" period="" lastSyncLabel={lastSyncLabel} syncPendientes={syncStatus?.counts.pendientes}
        isConnected={isConnected} enProcesoCount={documentsHref === "/documentos" ? enProcesoCount ?? 0 : 0}
        pprCount={documentsHref === "/documentos" ? pprCount ?? 0 : 0} />
      <main className="ui-page flex-1">
        <PageHeader
          title="Inicio"
          className={headerType}
          description={<span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5"><span className="font-medium text-brand-gray-800">{company || "Empresa activa"}</span><span className="font-mono text-xs text-brand-gray-600">RUC {activeRuc}</span></span>}
          actions={<div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className={controlSize} onClick={() => setEditingWidgets(true)}>
              <SlidersHorizontal aria-hidden /> Personalizar widgets
            </Button>
            {user && (user.rol === "SUPERADMIN" || !isPlanBlocked(user.planEstado)) && (
              <DashboardTour user={user} scope={scope} hasModule={hasModule} canManage={canManage} activeRuc />
            )}
            {canIssue && <Link href="/emitir?tipo=01" className={buttonVariants({ className: controlSize })}><FilePlus aria-hidden /> Emitir factura</Link>}
          </div>}
        />

        <section aria-labelledby="dashboard-periodo" aria-busy={loading} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 id="dashboard-periodo" className="text-base leading-6 font-semibold tracking-tight text-brand-gray-900 lg:text-lg">Resumen del período</h2>
            <div className="relative max-w-full">
              <CalendarDays aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-brand-gray-600" />
              <label htmlFor="dashboard-mes" className="sr-only">Período del dashboard</label>
              <select id="dashboard-mes" value={periodKey} onChange={(event) => setPeriodKey(event.target.value)}
                className="min-h-11 max-w-full cursor-pointer appearance-none rounded-lg border border-brand-gray-200 bg-white py-2 pr-8 pl-9 text-base font-medium text-brand-gray-900 hover:border-brand-gray-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red sm:text-sm">
                {periods.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-brand-gray-600" />
            </div>
          </div>
          {loadError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p role="alert">No se pudieron cargar los comprobantes de este período.</p>
              <Button variant="outline" className={controlSize} onClick={dashboard.retry}>Reintentar</Button>
            </div>
          ) : loading ? (
            <div role="status" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <span className="sr-only">Cargando indicadores…</span>
              {["ventas", "compras", "retenciones", "sin-autorizar"].map((metric) => <Skeleton key={metric} className="min-h-28 rounded-xl" />)}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <KpiCard label="Ventas" value={formatCurrency(totalVentas)} count={ventasCount} />
              <KpiCard label="Compras" value={formatCurrency(totalCompras)} count={comprasCount} />
              <KpiCard label="Retenciones" value={formatCount(retencionesCount)} />
              <KpiCard label="Sin autorizar" value={formatCount(noAuthCount)} />
            </div>
          )}
          {partialTotal !== null && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Resumen parcial de {formatCount(dashboard.loadedCount)} de {formatCount(partialTotal)} comprobantes.
          </p>}
        </section>

        {(certWarning || pending > 0) && (
          <section aria-label="Pendientes" className="divide-y divide-amber-200 rounded-xl border border-amber-200 bg-amber-50 text-amber-950">
            {certWarning && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <p className="flex items-center gap-2 text-sm"><AlertTriangle aria-hidden className="size-4 shrink-0 text-amber-700" />{certWarning}</p>
                {hasModule("configuracion") && <Link href="/configuracion" className={buttonVariants({ variant: "outline", className: controlSize })}>Revisar firma</Link>}
              </div>
            )}
            {pending > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <p className="flex items-start gap-2 text-sm leading-5"><Clock3 aria-hidden className="mt-0.5 size-4 shrink-0 text-amber-800" /><span><strong className="tabular-nums">{formatCount(pending)}</strong> {pending === 1 ? "comprobante en espera del SRI" : "comprobantes en espera del SRI"}</span></p>
                {documentsHref === "/documentos" && <Link href="/documentos?estado=EN_PROCESO" className={buttonVariants({ variant: "outline", className: controlSize })}>Ver pendientes <ArrowRight aria-hidden /></Link>}
              </div>
            )}
          </section>
        )}

        <DashboardWidgets widgets={recommendedWidgets} preferenceKey={`exa:dashboard:widgets:v1:${scope}`}
          editing={editingWidgets} onClose={() => setEditingWidgets(false)} />
      </main>
    </>
  );
}
