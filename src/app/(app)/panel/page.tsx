"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, Building2, CalendarDays, ChevronDown, ChevronRight, CircleX, Clock3, Download, CirclePlus, MessageSquare, Receipt, Send, SlidersHorizontal, TriangleAlert } from "lucide-react";
import Topbar from "@/components/layout/Topbar";
import { formatDateRangeLabel, getQuickPeriods } from "@/components/DateRangeFilter";
import FlowComparisonChart from "@/components/charts/FlowComparisonChart";
import ExpenseCategoryChart from "@/components/charts/ExpenseCategoryChart";
import WeeklyActivityChart from "@/components/charts/WeeklyActivityChart";
import DocumentDistributionChart from "@/components/charts/DocumentDistributionChart";
import DashboardTour from "@/components/dashboard/DashboardTour";
import DashboardWidgets, { type DashboardWidget } from "@/components/dashboard/DashboardWidgets";
import { dashboardPlan } from "@/components/dashboard/dashboard-plan";
import ListaComprobantes from "@/components/documentos/ListaComprobantes";
import { FranjaCifras } from "@/components/ui/FranjaCifras";
import { useDashboardData } from "@/hooks/useDashboardData";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import { statusLabel } from "@/components/ui/StatusBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatCount, formatCurrency } from "@/lib/chartTheme";
import { contraparte, fechaEmision, tipoComprobante } from "@/lib/documentos-resumen";
import { isPlanBlocked } from "@/lib/subscription-access";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const issueLinks = [
  { href: "/emitir?tipo=07", label: "Emitir retención" },
  { href: "/emitir?tipo=04", label: "Emitir nota de crédito" },
  { href: "/emitir?tipo=05", label: "Emitir nota de débito" },
];
const headerType = "sm:items-center [&_h1]:text-[1.75rem] [&_h1]:leading-tight [&_h1]:font-semibold [&_h1]:text-brand-gray-900";
const controlSize = "min-h-11 px-4 text-sm font-semibold";
const disclosure = "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento [&::-webkit-details-marker]:hidden";

const facturas = (total: number) => `${formatCount(total)} ${total === 1 ? "factura" : "facturas"}`;

/** "Diciembre 2026" */
function mesYAnio(desde: string) {
  const mes = new Date(`${desde}T12:00:00`).toLocaleDateString("es-EC", { month: "long" });
  return `${mes[0].toUpperCase()}${mes.slice(1)} ${desde.slice(0, 4)}`;
}

function DashboardSection({ title, children, action, description }: { title: string; children: ReactNode; action?: ReactNode; description?: string }) {
  return (
    <section className="h-full min-w-0 rounded-xl border border-brand-gray-200 bg-card p-4 sm:p-5" aria-label={title}>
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
        <Topbar title="Inicio" hideTitle />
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
              className="rounded-xl border border-brand-gray-200 bg-card"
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
    loading, loadError, certWarning, taxSummary, totalVentas,
    totalCompras, ventasCount, comprasCount, retencionesCount, noAuthCount,
    recentDocs, syncStatus, enProcesoCount, pprCount, weeklyTrend,
  } = dashboard;
  const company = dashboard.razonSocialEmisor || rucList.find(({ ruc }) => ruc === activeRuc)?.razonSocial;
  const formattedPeriod = formatDateRangeLabel(period);
  const pending = (enProcesoCount ?? 0) + (pprCount ?? 0);
  const partialTotal = dashboard.totalCount !== null && dashboard.totalCount > dashboard.loadedCount ? dashboard.totalCount : null;
  const iva = taxSummary.ivaAPagar;
  const mes = new Date(`${period.from}T12:00:00`).toLocaleDateString("es-EC", { month: "long" });
  const noAutorizados = dashboard.sinAutorizar.noAutorizados;
  // Lo más grave primero.
  const avisos = [
    noAutorizados > 0 && {
      id: "rechazados", icon: CircleX, tono: "text-acento",
      texto: `${formatCount(noAutorizados)} ${noAutorizados === 1 ? "comprobante no autorizado" : "comprobantes no autorizados"} en ${mes}`,
      accion: "Ver comprobantes",
      href: documentsHref === "/documentos" ? `/documentos?estado=NO_AUTORIZADO&desde=${period.from}&hasta=${period.to}` : null,
    },
    pending > 0 && {
      id: "espera", icon: Clock3, tono: "text-aviso",
      texto: `${formatCount(pending)} ${pending === 1 ? "comprobante" : "comprobantes"} en espera del SRI`,
      accion: "Ver pendientes",
      href: documentsHref === "/documentos" ? "/documentos?estado=EN_PROCESO" : null,
    },
    certWarning && {
      id: "firma", icon: TriangleAlert, tono: "text-aviso", texto: certWarning.replace(/\.$/, ""),
      accion: "Revisar firma", href: hasModule("configuracion") ? "/configuracion" : null,
    },
  ].filter((aviso) => aviso !== false && aviso !== null && aviso !== "");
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
          tipo: tipoComprobante(doc),
          nombre: contraparte(doc, activeRuc).nombre,
          secuencial: doc.secuencial || "—",
          fecha: fechaEmision(doc),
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
    id: "accesos", title: "Accesos rápidos", visible: false,
    content: (
      <DashboardSection title="Accesos rápidos">
        <ul className="grid gap-2 sm:grid-cols-2">
          {plan.links.slice(0, 6).map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-11 items-center gap-2 rounded-lg border border-brand-gray-200 px-3 py-2 text-sm font-medium hover:border-brand-red/40 hover:bg-brand-red-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento">
                <Icon className="size-4 shrink-0 text-acento" aria-hidden />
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
    id: "plan", title: "Cupos del plan", visible: false,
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
    id: "actividad", title: "Ventas y compras por semana", wide: !showTax,
    content: (
      <DashboardSection title="Ventas y compras por semana">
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
    id: "documentos", title: "Comprobantes recientes", wide: true,
    content: (
      <DashboardSection title="Comprobantes recientes" action={
        <div className="flex flex-wrap items-center gap-2">
          {recentDocs.length > 0 && (
            <Button variant="outline" className={controlSize} onClick={() => void exportRecent()} disabled={exporting}>
              <Download aria-hidden /> {exporting ? "Exportando…" : "Exportar Excel"}
            </Button>
          )}
          <Link href={documentsHref} className={cn(buttonVariants({ variant: "ghost", className: controlSize }))}>Ver documentos <ArrowRight aria-hidden /></Link>
        </div>
      }>
        {loading ? <Skeleton className="h-36 rounded-lg" /> : loadError ? (
          <p className="py-5 text-sm text-brand-gray-600">No se pudo cargar la actividad reciente.</p>
        ) : recentDocs.length === 0 ? (
          <EmptyState compact icon={<Receipt aria-hidden className="size-5" />} title="Sin comprobantes en este período" />
        ) : (
          <div className="-mx-4 -mb-4 sm:-mx-5 sm:-mb-5 sm:px-1.5 sm:pb-1.5"><ListaComprobantes docs={recentDocs} activeRuc={activeRuc} /></div>
        )}
      </DashboardSection>
    ),
  });
  if (showTax) widgets.push({
    id: "iva", title: "IVA estimado", narrow: true,
    content: (
      <DashboardSection title="IVA estimado">
        {loading ? <Skeleton className="h-20 rounded-lg" /> : loadError
          ? <p className="text-sm text-brand-gray-600">Estimación no disponible.</p>
          : <>
              <p className="text-sm font-medium text-brand-gray-600">{iva > 0 ? "A pagar" : iva < 0 ? "Saldo a favor" : "Sin saldo"}</p>
              <p className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-tight text-brand-gray-900 tabular-nums [overflow-wrap:anywhere]">{formatCurrency(Math.abs(iva))}</p>
              <dl className="mt-3 space-y-2 border-t border-brand-gray-200 pt-3 text-[0.8125rem] leading-5 text-brand-gray-700">
                <div className="flex justify-between gap-2"><dt>IVA de ventas</dt><dd className="tabular-nums">{formatCurrency(taxSummary.totalVentasIva)}</dd></div>
                <div className="flex justify-between gap-2"><dt>IVA de compras deducibles</dt><dd className="tabular-nums">{formatCurrency(taxSummary.totalComprasIva)}</dd></div>
                <div className="flex justify-between gap-2"><dt>Retenciones</dt><dd className="tabular-nums">{formatCurrency(taxSummary.totalRetencionesImporte)}</dd></div>
              </dl>
            </>}
        <Link href={hasModule("control-tributario") ? "/control-tributario" : "/declaraciones"} className={cn(buttonVariants({ variant: "outline", className: `mt-4 ${controlSize}` }))}>Revisar IVA <ArrowRight aria-hidden /></Link>
      </DashboardSection>
    ),
  });
  if (canAsk) widgets.push({
    id: "asistente", title: "Asistente IA", visible: false,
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
            className="block w-full resize-y rounded-lg border border-brand-gray-300 bg-card px-3 py-2.5 text-base leading-6 text-brand-gray-900 placeholder:text-brand-gray-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-acento sm:text-sm" />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" className={controlSize} disabled={!chatQuery.trim()}><Send aria-hidden /> Consultar</Button>
            <Link href="/asistente" className={cn(buttonVariants({ variant: "ghost", className: controlSize }))}><MessageSquare aria-hidden /> Abrir asistente</Link>
          </div>
        </form>
      </DashboardSection>
    ),
  });
  if (canIssue) widgets.push({
    id: "emitir", title: "Otras emisiones", visible: false,
    content: (
      <DashboardSection title="Otras emisiones">
        <ul className="divide-y divide-brand-gray-100">
          {issueLinks.map(({ href, label }) => <li key={href}>
            <Link href={href} className="flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 text-sm font-medium text-brand-gray-800 hover:bg-brand-gray-50 hover:text-acento focus-visible:outline-2 focus-visible:outline-acento">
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
  const principales = ["actividad", "iva", "documentos"];
  const orden = (id: string) => principales.includes(id) ? principales.indexOf(id) : principales.length;
  const recommendedWidgets = [...widgets].sort((a, b) => orden(a.id) - orden(b.id));

  return (
    <>
      <Topbar title="Inicio" hideTitle lastSyncAt={syncStatus?.lastSyncAt} syncPendientes={documentsHref === "/documentos" ? syncStatus?.counts.pendientes : 0}
        enProcesoCount={documentsHref === "/documentos" ? enProcesoCount ?? 0 : 0}
        pprCount={documentsHref === "/documentos" ? pprCount ?? 0 : 0} />
      <main className="ui-page flex-1">
        <PageHeader
          title="Inicio"
          className={headerType}
          description={<span className="md:hidden">{company || "Empresa activa"}</span>}
          actions={<div className="flex flex-wrap gap-2.5">
            <div className="relative max-w-full">
              <CalendarDays aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2" />
              <label htmlFor="dashboard-mes" className="sr-only">Período</label>
              <select id="dashboard-mes" value={periodKey} onChange={(event) => setPeriodKey(event.target.value)}
                className="min-h-11 max-w-full cursor-pointer appearance-none rounded-lg border border-brand-gray-200 bg-card py-2 pr-9 pl-10 text-base font-semibold text-brand-gray-900 hover:bg-brand-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento sm:text-sm">
                {periods.map((option) => <option key={option.key} value={option.key}>{mesYAnio(option.from)}</option>)}
              </select>
              <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-brand-gray-600" />
            </div>
            {canIssue && <Link href="/emitir?tipo=01" className={cn(buttonVariants({ className: controlSize }))}><CirclePlus aria-hidden className="size-[17px]" /> Emitir factura</Link>}
          </div>}
        />

        <div aria-busy={loading} className="space-y-3">
          {loadError ? (
            <div className="ui-banner-warning flex flex-wrap items-center justify-between gap-3 text-sm">
              <p role="alert">No se pudieron cargar los comprobantes de este período.</p>
              <Button variant="outline" className={controlSize} onClick={dashboard.retry}>Reintentar</Button>
            </div>
          ) : loading ? (
            <div role="status">
              <span className="sr-only">Cargando indicadores…</span>
              <Skeleton className="h-52 rounded-xl xl:h-[108px]" />
            </div>
          ) : (
            <FranjaCifras label={`Resumen de ${formattedPeriod}`} cifras={[
              { label: "Ventas", value: formatCurrency(totalVentas), detail: facturas(ventasCount) },
              { label: "Compras", value: formatCurrency(totalCompras), detail: facturas(comprasCount) },
              { label: "Retenciones", value: formatCount(retencionesCount), detail: formatCurrency(taxSummary.totalRetencionesImporte) },
              { label: "Sin autorizar", value: formatCount(noAuthCount), detail: dashboard.sinAutorizar.texto },
            ]} />
          )}
          {partialTotal !== null && <p role="status" className="ui-banner-warning text-sm">
            Resumen parcial de {formatCount(dashboard.loadedCount)} de {formatCount(partialTotal)} comprobantes.
          </p>}
        </div>

        {avisos.length > 0 && (
          <section aria-label="Avisos" className="rounded-xl border border-brand-gray-200 bg-card px-4 py-1.5 sm:px-5">
            <ul>
              {avisos.map(({ id, icon: Icon, tono, texto, accion, href }) => (
                <li key={id} className="flex items-center gap-3 border-t border-brand-gray-100 first:border-t-0">
                  <Icon aria-hidden className={`size-5 shrink-0 ${tono}`} strokeWidth={1.8} />
                  <p className="min-w-0 flex-1 py-2.5 text-[15px] leading-snug font-medium text-brand-gray-900">{texto}</p>
                  {href && <Link href={href} className="flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-lg text-sm font-semibold text-acento hover:underline focus-visible:outline-2 focus-visible:outline-acento">
                    {accion}<ChevronRight aria-hidden className="size-4" />
                  </Link>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <DashboardWidgets widgets={recommendedWidgets} preferenceKey={`exa:dashboard:widgets:v1:${scope}`}
          editing={editingWidgets} onClose={() => setEditingWidgets(false)} />
        <div className="flex flex-wrap justify-end gap-2">
          {user && (user.rol === "SUPERADMIN" || !isPlanBlocked(user.planEstado)) && (
            <DashboardTour user={user} scope={scope} hasModule={hasModule} canManage={canManage} activeRuc />
          )}
          <Button type="button" variant="ghost" className="min-h-10" onClick={() => setEditingWidgets(true)}>
            <SlidersHorizontal aria-hidden /> Personalizar widgets
          </Button>
        </div>
      </main>
    </>
  );
}
