"use client";

import { useEffect, useState } from "react";
import { CODIGOS_PLANES_ATI } from "@/lib/plan-unico";
import { getPlan } from "@/lib/plans";
import { toPublicPlan, type PublicPlan } from "@/lib/public-plans";

function fallbackPlans(): PublicPlan[] {
  return CODIGOS_PLANES_ATI.map((codigo) => toPublicPlan(getPlan(codigo)));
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
        if (Array.isArray(data.plans)) {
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
