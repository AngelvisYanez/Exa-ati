import { reducir } from "./foto-factura";
import { sriClient } from "./sriClient";

export type DocumentoLeido = { nombre: string; texto: string; truncado: boolean };

/** Incluye los formatos antiguos de Office para explicar cómo guardarlos en vez de mostrarlos bloqueados. */
export const FORMATOS_ARCHIVO = ".xlsx,.xls,.csv,.tsv,.pdf,.docx,.doc,.txt,image/*";
const MAX_ARCHIVO = 6 * 1024 * 1024;

export const esImagen = (archivo: File) => archivo.type.startsWith("image/");

function aBase64(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(",")[1] ?? "");
    lector.onerror = () => rechazar(new Error("No se pudo abrir el archivo."));
    lector.readAsDataURL(archivo);
  });
}

const lecturas = new WeakMap<File, Promise<DocumentoLeido>>();

/** Lee un archivo una sola vez: reintentar la pregunta no consume otra lectura. */
export function leerDocumento(archivo: File): Promise<DocumentoLeido> {
  const previa = lecturas.get(archivo);
  if (previa) return previa;
  const lectura = (async () => {
    if (!archivo.size) throw new Error("El archivo está vacío.");
    if (!esImagen(archivo) && archivo.size > MAX_ARCHIVO) throw new Error("El archivo supera los 6 MB.");
    const contenido = esImagen(archivo) ? await reducir(archivo) : await aBase64(archivo);
    const { data } = (await sriClient.readChatFile(archivo.name, contenido)) as { data: DocumentoLeido };
    return data;
  })();
  lecturas.set(archivo, lectura);
  lectura.catch(() => lecturas.delete(archivo));
  return lectura;
}
