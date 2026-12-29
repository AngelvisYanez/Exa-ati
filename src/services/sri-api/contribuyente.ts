import { z } from 'zod';
import { db } from './db';
import { CatalogoInvalido } from './catalogo-productos';

/** Servicio que usa la página «Consulta de RUC» de SRI en línea. No está documentado: puede cambiar o no responder. */
const CATASTRO = 'https://srienlinea.sri.gob.ec/sri-catastro-sujeto-servicio-internet/rest';
const ESPERA_MS = 8_000;

const texto = z.string().nullish().transform((v) => v?.trim() ?? '');
const contribuyentes = z.array(z.object({ numeroRuc: z.string(), razonSocial: z.string().trim().min(1), estadoContribuyenteRuc: texto }));
const establecimientos = z.array(z.object({ nombreFantasiaComercial: texto, direccionCompleta: texto, estado: texto, matriz: texto }));

export interface Contribuyente {
  ruc: string;
  razonSocial: string;
  nombreComercial: string;
  direccion: string;
  /** Estado del RUC en el SRI (ACTIVO, SUSPENDIDO…). Vacío si el dato no viene del SRI. */
  estado: string;
  fuente: 'SRI' | 'COMPROBANTES';
}

async function leer<T extends z.ZodType>(ruta: string, forma: T, signal: AbortSignal): Promise<z.infer<T>> {
  const res = await fetch(`${CATASTRO}/${ruta}`, { headers: { Accept: 'application/json' }, cache: 'no-store', redirect: 'error', signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return forma.parse(res.status === 204 ? [] : await res.json());
}

/** Datos públicos del RUC, o null si el SRI responde que no lo tiene. Lanza un error si el SRI no responde bien. */
async function consultarSri(ruc: string): Promise<Contribuyente | null> {
  const signal = AbortSignal.timeout(ESPERA_MS);
  const [lista, locales] = await Promise.all([
    leer(`ConsolidadoContribuyente/obtenerPorNumerosRuc?ruc=${ruc}`, contribuyentes, signal),
    // Sin la dirección, la razón social sigue sirviendo.
    leer(`Establecimiento/consultarPorNumeroRuc?numeroRuc=${ruc}`, establecimientos, signal).catch(() => []),
  ]);
  if (!lista.length) return null;
  const datos = lista.find((c) => c.numeroRuc === ruc);
  if (!datos) throw new Error('respuesta de otro RUC');
  const matriz = locales.find((e) => e.matriz.toUpperCase() === 'SI') ?? locales.find((e) => e.estado.toUpperCase() === 'ABIERTO');
  return {
    ruc, razonSocial: datos.razonSocial, estado: datos.estadoContribuyenteRuc,
    nombreComercial: matriz?.nombreFantasiaComercial ?? '', direccion: matriz?.direccionCompleta ?? '', fuente: 'SRI',
  };
}

/** Razón social según los comprobantes de la misma empresa: respaldo cuando el SRI no responde. */
async function buscarEnComprobantes(tenantId: string, ruc: string): Promise<Contribuyente | null> {
  const fila = await db.queryOne<{ nombre: string }>(
    `SELECT CASE WHEN emisor_ruc = $1 THEN emisor_razon_social ELSE receptor_razon_social END AS nombre
     FROM comprobantes
     WHERE tenant_id = $2 AND ((emisor_ruc = $3 AND emisor_razon_social <> '') OR (receptor_identificacion = $4 AND receptor_razon_social <> ''))
     ORDER BY fecha_emision DESC LIMIT 1`, [ruc, tenantId, ruc, ruc]);
  return fila?.nombre ? { ruc, razonSocial: fila.nombre, nombreComercial: '', direccion: '', estado: '', fuente: 'COMPROBANTES' } : null;
}

export async function buscarContribuyente(tenantId: string, ruc: string): Promise<Contribuyente> {
  let datos: Contribuyente | null;
  try {
    datos = await consultarSri(ruc);
  } catch (error) {
    console.warn('[contribuyente] el SRI no respondió:', error instanceof Error ? error.name : 'Error');
    datos = await buscarEnComprobantes(tenantId, ruc);
    if (!datos) throw new CatalogoInvalido('El SRI no responde en este momento. Escribe los datos a mano o inténtalo más tarde.', 503);
  }
  if (!datos) throw new CatalogoInvalido('El SRI no tiene registrado ese RUC.', 404);
  return datos;
}
