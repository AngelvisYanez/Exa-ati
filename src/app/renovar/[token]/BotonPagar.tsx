"use client";

import { useEffect, useState } from "react";

/** Funciona sin JavaScript; con él evita un segundo envío. */
export default function BotonPagar({ texto }: { texto: string }) {
  const [abriendo, setAbriendo] = useState(false);
  useEffect(() => {
    // Al volver de la página de pago, que se abre en otra pestaña.
    const restaurar = () => setAbriendo(false);
    window.addEventListener("pageshow", restaurar);
    window.addEventListener("focus", restaurar);
    return () => { window.removeEventListener("pageshow", restaurar); window.removeEventListener("focus", restaurar); };
  }, []);
  return (
    <button type="submit" aria-disabled={abriendo} onClick={(e) => { if (abriendo) e.preventDefault(); else setTimeout(() => setAbriendo(true)); }}
      className="min-h-12 w-full cursor-pointer rounded-[10px] bg-pos-brand px-4 text-base font-semibold text-white transition-colors hover:bg-pos-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pos-brand/40 focus-visible:ring-offset-2 aria-disabled:opacity-60">
      {abriendo ? "Abriendo BENDO…" : texto}
    </button>
  );
}
