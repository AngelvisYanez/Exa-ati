import { useSyncExternalStore } from "react";
import { apiFetch } from "./apiFetch";

const LADO_MAX = 2000;

/** Reduce la foto en el navegador: pesa menos y pierde la ubicación y demás datos de la cámara. */
export async function reducir(archivo: File): Promise<string> {
  const imagen = await createImageBitmap(archivo).catch(() => { throw new Error("No se pudo abrir la foto. Usa una imagen JPG, PNG o WebP."); });
  const escala = Math.min(1, LADO_MAX / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(imagen.width * escala));
  lienzo.height = Math.max(1, Math.round(imagen.height * escala));
  const contexto = lienzo.getContext("2d")!;
  contexto.fillStyle = "#fff";
  contexto.fillRect(0, 0, lienzo.width, lienzo.height);
  contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  imagen.close();
  return lienzo.toDataURL("image/jpeg", 0.85).split(",")[1];
}

const lecturas = new WeakMap<File, Promise<unknown>>();

/** Lee una foto una sola vez: volver a montar la pantalla no consume otra lectura. */
export function leerFoto<T>(archivo: File, url: string): Promise<T> {
  const previa = lecturas.get(archivo);
  if (previa) return previa as Promise<T>;
  const lectura = (async () => {
    const res = await apiFetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imagen: await reducir(archivo) }) });
    const cuerpo = (await res.json().catch(() => null)) as { data?: T; message?: string } | null;
    if (!res.ok || !cuerpo?.data) throw new Error(cuerpo?.message ?? "No se pudo leer la foto.");
    return cuerpo.data;
  })();
  lecturas.set(archivo, lectura);
  lectura.catch(() => lecturas.delete(archivo));
  return lectura;
}

export type DestinoFoto = "gasto" | "compra";
let pendiente: { archivo: File; destino: DestinoFoto } | null = null;
const oyentes = new Set<() => void>();

/** Foto elegida en el asistente que espera a que se abra Gastos o Inventario. Vive solo en memoria. */
export function dejarFoto(valor: typeof pendiente) {
  pendiente = valor;
  oyentes.forEach((avisar) => avisar());
}

const suscribir = (avisar: () => void) => { oyentes.add(avisar); return () => { oyentes.delete(avisar); }; };

export function useFotoPendiente(destino: DestinoFoto): File | null {
  const actual = useSyncExternalStore(suscribir, () => pendiente, () => null);
  return actual?.destino === destino ? actual.archivo : null;
}
