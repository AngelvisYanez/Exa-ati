/**
 * Tokens visuales de los formularios de emisión.
 * Los colores salen de los tokens de `globals.css`, que cubren claro y oscuro;
 * ningún componente debe repetir estas clases.
 */

export const control =
  "h-9 w-full rounded-lg border border-brand-gray-200 bg-card px-2.5 text-sm text-brand-gray-900 shadow-none placeholder:text-brand-gray-500 focus-visible:border-brand-red focus-visible:ring-3 focus-visible:ring-brand-red/15";

export const alturaControl = "h-9";
export const radioControl = "rounded-lg";
export const foco = "focus-visible:outline-2 focus-visible:outline-brand-red";

export const tarjeta = "rounded-2xl border border-brand-gray-200 bg-card shadow-sm";

export const tono = {
  exito: "border-success/20 bg-success-pale text-success",
  aviso: "border-brand-amber/40 bg-aviso-pale text-aviso",
  avisoFuerte: "border-brand-amber/40 bg-aviso-pale text-aviso",
  info: "border-brand-sky/25 bg-info-pale text-info",
} as const;

/** Texto y borde de un campo válido pero con advertencia (no bloquea). */
export const advertenciaCampo = { texto: "text-aviso", borde: "border-brand-amber/60 focus-visible:border-brand-amber" } as const;

export const ambienteTono = {
  punto: { produccion: "bg-exito-solido", pruebas: "bg-brand-amber" },
  pill: { produccion: "bg-exito-solido text-white", pruebas: "bg-aviso-pale text-aviso" },
} as const;

export const chip = {
  base: "h-8 rounded-full border px-3 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-brand-red",
  activo: "border-brand-red bg-brand-red text-white",
  inactivo: "border-brand-gray-200 bg-card text-brand-gray-700",
} as const;

export const boton = {
  primario: "h-10 w-full rounded-lg bg-brand-red text-white hover:brightness-90",
  secundario: "h-9 rounded-lg border-brand-gray-200 bg-card",
} as const;

export function money(value: number): string {
  return `$${value.toFixed(2)}`;
}

export function esProduccion(ambiente: string): boolean {
  return ambiente === "2";
}

export function nombreAmbiente(ambiente: string): string {
  return esProduccion(ambiente) ? "Producción" : "Pruebas";
}
