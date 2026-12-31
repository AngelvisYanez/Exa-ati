"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";

const CLAVE_MENU = "exa:menu";
const CLAVE_TEMA = "exa:tema";
const CAMBIO = "exa:preferencias";

const leer = (clave: string) => {
  try { return localStorage.getItem(clave); } catch { return null; }
};

/** Copia en memoria: si el navegador bloquea localStorage, la elección dura la visita. */
const memoria = new Map<string, string>();
const valor = (clave: string) => memoria.get(clave) ?? leer(clave);

function guardar(clave: string, nuevo: string) {
  memoria.set(clave, nuevo);
  try { localStorage.setItem(clave, nuevo); } catch { /* Solo para esta visita. */ }
  window.dispatchEvent(new Event(CAMBIO));
}

function suscribir(avisar: () => void) {
  const otraPestana = () => { memoria.clear(); avisar(); };
  window.addEventListener(CAMBIO, avisar);
  window.addEventListener("storage", otraPestana);
  return () => {
    window.removeEventListener(CAMBIO, avisar);
    window.removeEventListener("storage", otraPestana);
  };
}

const enServidor = () => false;

export function useMenuEncogido() {
  const encogido = useSyncExternalStore(suscribir, () => valor(CLAVE_MENU) === "encogido", enServidor);
  // El ancho y las etiquetas salen del atributo: así no hay salto antes de hidratar.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-menu-encogido", valor(CLAVE_MENU) === "encogido");
  }, [encogido]);
  return [encogido, (nuevo: boolean) => guardar(CLAVE_MENU, nuevo ? "encogido" : "abierto")] as const;
}

/** Elección guardada; quien la aplica es `useAplicarTema`. */
export function useTemaOscuro() {
  const oscuro = useSyncExternalStore(suscribir, () => valor(CLAVE_TEMA) === "oscuro", enServidor);
  return [oscuro, (nuevo: boolean) => guardar(CLAVE_TEMA, nuevo ? "oscuro" : "claro")] as const;
}

/** Solo dentro de la aplicación: al salir a la web pública o al inicio de sesión vuelve el claro. */
export function useAplicarTema() {
  const [oscuro] = useTemaOscuro();
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", valor(CLAVE_TEMA) === "oscuro");
    window.dispatchEvent(new Event(CAMBIO));
  }, [oscuro]);
  useLayoutEffect(() => () => {
    document.documentElement.classList.remove("dark");
    window.dispatchEvent(new Event(CAMBIO));
  }, []);
}

/** Lo que se ve ahora mismo, también fuera de la aplicación (avisos emergentes). */
export function useTemaVisible() {
  return useSyncExternalStore(suscribir, () => document.documentElement.classList.contains("dark"), enServidor);
}
