"use client";

import { useEffect, useState } from "react";
import { FALLBACK_PLANS, SYSTEM_PLAN_CODES } from "@/lib/plans";

export interface PublicPlan {
  codigo: string;
  nombre: string;
  descripcion: string;
  maxEmpresas: number;
  precioMensual: number;
  precioAnual: number | null;
  moneda: string;
  modulosCount: number;
}

function fallbackPlans(): PublicPlan[] {
  return SYSTEM_PLAN_CODES.map((codigo) => {
    const p = FALLBACK_PLANS[codigo];
    return {
      codigo: p.codigo,
      nombre: p.nombre,
      descripcion: p.descripcion,
      maxEmpresas: p.maxEmpresas,
      precioMensual: p.precioMensual,
      precioAnual: p.precioAnual,
      moneda: p.moneda,
      modulosCount: p.modulos.length,
    };
  });
}

/**
 * Planes cobrables publicados por el admin (/administracion/planes).
 * Usa el fallback estático mientras carga o si la API no responde.
 */
export function usePublicPlans() {
  const [plans, setPlans] = useState<PublicPlan[]>(fallbackPlans);
  const [payphoneConfigured, setPayphoneConfigured] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    fetch("/api/billing/payphone/prepare", {
      headers: { accept: "application/json" },
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.plans) && data.plans.length > 0) {
          setPlans(data.plans);
        }
        setPayphoneConfigured(Boolean(data.configured));
      })
      .catch(() => {
        /* mantiene fallback */
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return { plans, payphoneConfigured, loading };
}
