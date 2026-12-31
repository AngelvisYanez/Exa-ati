"use client";

import { useState, useEffect, useMemo } from "react";
import { sriClient, Comprobante } from "@/lib/sriClient";
import { detalleSinAutorizar } from "@/lib/documentos-resumen";
import { calculateTaxSummary } from '@/services/sri-api/tax-calculator';
import {
  getComprobantesListLimit,
  toDateRangeParams,
  type DateRange,
} from "@/components/DateRangeFilter";
import type { WeeklyPoint } from "@/components/charts/WeeklyActivityChart";

function toTaxRows(docs: Comprobante[]) {
  return docs.map((d) => ({
    tipo: d.tipoComprobante,
    emisor_ruc: d.emisor?.ruc,
    receptor_identificacion: d.receptorIdentificacion,
    importe_total: d.importeTotal,
    subtotal_sin_impuesto: d.subtotal,
    propina: d.propina,
    categoria: d.categoria,
    estado: d.estado,
    fecha_emision: d.fechaEmision,
  }));
}

function groupByWeek(docs: Comprobante[], rucEmisor: string, { from, to }: DateRange): WeeklyPoint[] {
  const lastDay = Number(to.slice(-2));
  const weeks = Array.from({ length: Math.ceil(lastDay / 7) }, (_, index) => ({
    periodo: `${index * 7 + 1}–${Math.min(index * 7 + 7, lastDay)}`,
    ventas: 0,
    compras: 0,
  }));
  for (const doc of docs) {
    if (doc.tipoComprobante !== "01" || typeof doc.fechaEmision !== "string") continue;
    const date = doc.fechaEmision.slice(0, 10);
    if (date < from || date > to) continue;
    const week = weeks[Math.floor((Number(date.slice(-2)) - 1) / 7)];
    if (week) week[doc.emisor?.ruc === rucEmisor ? "ventas" : "compras"] += doc.importeTotal || 0;
  }
  return weeks;
}

export type SyncStatus = {
  lastSyncAt: string | null;
  lastSync: {
    procesados?: number;
    actualizados?: number;
    modo?: string;
    message?: string;
  } | null;
  counts: {
    total: number;
    emitidos: number;
    recibidos: number;
    pendientes: number;
  };
};

type DashboardResult = {
  key: string;
  docs: Comprobante[] | null;
  total: number | null;
  enProcesoCount: number | null;
  pprCount: number | null;
  razonSocialEmisor: string;
  certWarning: string | null;
  syncStatus: SyncStatus | null;
};

const noDocs: Comprobante[] = [];

function getCertificateWarning(expiry?: string | null) {
  if (!expiry) return null;
  const date = new Date(expiry);
  const days = Math.ceil((date.getTime() - Date.now()) / 86_400_000);
  if (!Number.isFinite(days) || days > 30) return null;
  if (days < 0) return `La firma electrónica venció el ${date.toLocaleDateString("es-EC")}.`;
  if (days === 0) return "La firma electrónica vence hoy.";
  return `La firma electrónica vence en ${days} ${days === 1 ? "día" : "días"}.`;
}

export function useDashboardData(activeRuc: string | null, dateRange: DateRange) {
  const { from, to } = dateRange;
  const [result, setResult] = useState<DashboardResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([activeRuc, from, to, attempt]);
  const current = result?.key === key ? result : null;
  const docs = current?.docs ?? noDocs;
  const rucEmisor = activeRuc ?? "";

  useEffect(() => {
    if (!sriClient.isAuthenticated() || !activeRuc) return;
    let active = true;
    const range = { from, to };
    const rangeParams = toDateRangeParams(range);
    Promise.all([
      sriClient.getComprobantes({ limit: getComprobantesListLimit(range), ...rangeParams }).catch(() => null),
      sriClient.getComprobantes({ estado: 'EN_PROCESO', limit: 1 }).catch(() => null),
      sriClient.getComprobantes({ estado: 'PPR', limit: 1 }).catch(() => null),
      sriClient.getEmisor().catch(() => null),
      sriClient.getSyncStatus().catch(() => null),
    ])
      .then(([compRes, enProcesoRes, pprRes, emisorRes, syncRes]) => {
        if (!active) return;
        const emisor = emisorRes?.success && emisorRes.emisor?.ruc === activeRuc ? emisorRes.emisor : null;
        setResult({
          key,
          docs: Array.isArray(compRes?.data) ? compRes.data : null,
          total: compRes?.meta?.total ?? null,
          enProcesoCount: enProcesoRes?.meta?.total ?? null,
          pprCount: pprRes?.meta?.total ?? null,
          razonSocialEmisor: emisor?.razonSocial || "",
          certWarning: getCertificateWarning(emisor?.certificadoExpiracion),
          syncStatus: syncRes?.success && syncRes.counts ? {
            lastSyncAt: syncRes.lastSyncAt,
            lastSync: syncRes.lastSync,
            counts: syncRes.counts,
          } : null,
        });
      });
    return () => { active = false; };
  }, [activeRuc, from, to, key]);

  const taxSummary = useMemo(
    () => calculateTaxSummary(toTaxRows(docs), rucEmisor),
    [docs, rucEmisor]
  );

  const getCategoryTotal = (catName: string) =>
    taxSummary.comprasDeducibles
      .filter((d) => (d as { categoria?: string }).categoria === catName)
      .reduce((s, d) => s + (parseFloat(String((d as { importe_total?: number }).importe_total ?? 0)) || 0), 0);

  const categories = [
    { name: "Alimentación", amount: getCategoryTotal("Alimentación") },
    { name: "Salud", amount: getCategoryTotal("Salud") },
    { name: "Educación", amount: getCategoryTotal("Educación") },
    { name: "Vivienda", amount: getCategoryTotal("Vivienda") },
    { name: "Vestimenta", amount: getCategoryTotal("Vestimenta") },
    { name: "Negocio/Servicios", amount: getCategoryTotal("Negocio/Servicios") },
    {
      name: "Otros",
      amount: taxSummary.comprasDeducibles
        .filter((d) => !(d as { categoria?: string }).categoria || (d as { categoria?: string }).categoria === "Otros")
        .reduce((s, d) => s + (parseFloat(String((d as { importe_total?: number }).importe_total ?? 0)) || 0), 0),
    },
  ];

  const weeklyTrend = useMemo(() => groupByWeek(docs, rucEmisor, { from, to }), [docs, rucEmisor, from, to]);

  return {
    loading: Boolean(activeRuc) && !current,
    isConnected: Boolean(current?.docs),
    loadError: current?.docs === null,
    retry: () => setAttempt((value) => value + 1),
    loadedCount: docs.length,
    totalCount: current?.total ?? null,
    razonSocialEmisor: current?.razonSocialEmisor ?? "",
    certWarning: current?.certWarning ?? null,
    taxSummary,
    categories,
    weeklyTrend,
    totalVentas: taxSummary.totalVentasImporte,
    totalCompras: taxSummary.compras.reduce((total, doc) => total + (Number(doc.importe_total) || 0), 0),
    ventasCount: taxSummary.ventas.length,
    comprasCount: taxSummary.compras.length,
    retencionesCount: taxSummary.retenciones.length,
    noAuthCount: docs.filter((d) => d.estado !== "AUTORIZADO").length,
    sinAutorizar: detalleSinAutorizar(docs),
    notasCreditoCount: docs.filter((d) => d.tipoComprobante === "04").length,
    notasDebitoCount: docs.filter((d) => d.tipoComprobante === "05").length,
    recentDocs: docs.slice(0, 6),
    syncStatus: current?.syncStatus ?? null,
    enProcesoCount: current?.enProcesoCount ?? null,
    pprCount: current?.pprCount ?? null,
  };
}
