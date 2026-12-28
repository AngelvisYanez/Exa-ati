"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** El pago se hace en otra pestaña: esta consulta el resultado al volver y cada pocos segundos. */
export default function Actualizar() {
  const router = useRouter();
  useEffect(() => {
    const consultar = () => { if (document.visibilityState === "visible") router.refresh(); };
    const reloj = window.setInterval(consultar, 10_000);
    document.addEventListener("visibilitychange", consultar);
    return () => { window.clearInterval(reloj); document.removeEventListener("visibilitychange", consultar); };
  }, [router]);
  return null;
}
