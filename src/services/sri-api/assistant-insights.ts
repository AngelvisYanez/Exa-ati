import type { AssistantHome, AssistantNotice } from '@/lib/assistant-results';
import { AssistantError, getAssistantIssuer, type AssistantAccess } from './assistant-access';
import { catalogoDisponible } from './catalogo-productos';
import { contarComprasPendientes } from './compras';
import { db } from './db';

type Issuer = { id: string; ruc: string };
export type IssuerProfile = Issuer & { ambiente: string | null; certificado: string | Date | null };
export type Range = { desde: string; hasta: string };

const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });
const MAX_NOTICES = 5;

/** Fecha de calendario en Ecuador. En UTC el día cambiaría a las 19:00 locales. */
export function hoyEcuador(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function sumarDias(fecha: string, dias: number) {
  const value = new Date(`${fecha}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + dias);
  return value.toISOString().slice(0, 10);
}

function mesAnterior(periodo: string) {
  const [year, month] = periodo.split('-').map(Number);
  return new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
}

export function rangoMes(periodo: string, corte = 31): Range {
  const [year, month] = periodo.split('-').map(Number);
  const ultimo = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { desde: `${periodo}-01`, hasta: `${periodo}-${String(Math.min(corte, ultimo)).padStart(2, '0')}` };
}

/** Si uno de los meses está en curso, ambos se cortan en el mismo día para comparar períodos equivalentes. */
export function rangosComparacion(periodo: string | undefined, comparadoCon: string | undefined, hoy: string) {
  const mesActual = hoy.slice(0, 7);
  const actual = periodo ?? mesActual;
  const base = comparadoCon ?? mesAnterior(actual);
  if (actual > mesActual || base > mesActual) throw new AssistantError(422, 'Elige meses que ya hayan empezado.');
  if (actual === base) throw new AssistantError(422, 'Elige dos meses distintos para compararlos.');
  const parcial = actual === mesActual || base === mesActual;
  const corte = parcial ? Number(hoy.slice(8)) : 31;
  return { actual: rangoMes(actual, corte), base: rangoMes(base, corte), parcial };
}

export async function perfilEmisor(tenantId: string, issuer: Issuer): Promise<IssuerProfile> {
  const row = await db.queryOne<{ ambiente: string | null; certificado_valido_hasta: string | Date | null }>(
    'SELECT ambiente, certificado_valido_hasta FROM emisores WHERE tenant_id = $1 AND id = $2', [tenantId, issuer.id],
  );
  return { ...issuer, ambiente: row?.ambiente ?? null, certificado: row?.certificado_valido_hasta ?? null };
}

const sinPruebas = ({ ambiente }: IssuerProfile) => String(ambiente) === '2' ? "AND (ambiente IS NULL OR ambiente <> '1')" : '';

/** Solo documentos aceptados. Las notas de crédito restan. En producción se excluyen los de prueba. */
async function totalesPeriodo(tenantId: string, emisor: IssuerProfile, { desde, hasta }: Range) {
  const row = await db.queryOne<Record<string, string | number | null>>(
    `SELECT
       COALESCE(SUM(CASE WHEN emisor_ruc = $1 AND tipo = '01' THEN importe_total WHEN emisor_ruc = $2 AND tipo = '04' THEN -importe_total ELSE 0 END), 0) AS ventas,
       COALESCE(SUM(CASE WHEN emisor_ruc = $3 AND tipo = '01' THEN 1 ELSE 0 END), 0) AS facturas,
       COALESCE(SUM(CASE WHEN emisor_ruc <> $4 AND tipo = '01' THEN importe_total WHEN emisor_ruc <> $5 AND tipo = '04' THEN -importe_total ELSE 0 END), 0) AS compras
     FROM comprobantes
     WHERE tenant_id = $6 AND (emisor_ruc = $7 OR receptor_identificacion = $8)
       AND estado IN ('AUTORIZADO', 'PROCESADO') AND fecha_emision >= $9 AND fecha_emision <= $10 ${sinPruebas(emisor)}`,
    [emisor.ruc, emisor.ruc, emisor.ruc, emisor.ruc, emisor.ruc, tenantId, emisor.ruc, emisor.ruc, desde, hasta],
  );
  return { ventas: Number(row?.ventas ?? 0), facturas: Number(row?.facturas ?? 0), compras: Number(row?.compras ?? 0) };
}

function variacion(actual: number, base: number) {
  if (base <= 0) return actual === base ? 'Sin cambio' : 'Sin base para comparar';
  const cambio = Math.round(((actual - base) / base) * 1000) / 10;
  return `${cambio > 0 ? '+' : ''}${cambio.toLocaleString('es-EC')} %`;
}

const dia = (fecha: string) => fecha.split('-').reverse().join('/');
export const tramo = ({ desde, hasta }: Range) => `${dia(desde)} al ${dia(hasta)}`;

export async function compararMeses(tenantId: string, issuer: Issuer, args: { periodo?: string; comparadoCon?: string }, hoy = hoyEcuador()) {
  const rangos = rangosComparacion(args.periodo, args.comparadoCon, hoy);
  const emisor = await perfilEmisor(tenantId, issuer);
  const [actual, base] = await Promise.all([totalesPeriodo(tenantId, emisor, rangos.actual), totalesPeriodo(tenantId, emisor, rangos.base)]);
  const promedio = ({ ventas, facturas }: typeof actual) => facturas ? ventas / facturas : 0;
  const fila = (indicador: string, a: number, b: number, money = true) => ({
    indicador, actual: money ? usd.format(a) : String(a), anterior: money ? usd.format(b) : String(b), variacion: variacion(a, b),
  });
  return {
    text: [
      `Ventas del ${tramo(rangos.actual)}: ${usd.format(actual.ventas)}. Del ${tramo(rangos.base)}: ${usd.format(base.ventas)}. Variación: ${variacion(actual.ventas, base.ventas)}.`,
      rangos.parcial ? 'El mes en curso no ha terminado, así que ambos períodos se comparan hasta el mismo día.' : '',
    ].filter(Boolean).join('\n'),
    data: {
      data: [
        fila('Ventas', actual.ventas, base.ventas),
        fila('Facturas emitidas', actual.facturas, base.facturas, false),
        fila('Venta promedio por factura', promedio(actual), promedio(base)),
        fila('Compras', actual.compras, base.compras),
      ],
      grafico: [{ label: tramo(rangos.actual), value: actual.ventas }, { label: tramo(rangos.base), value: base.ventas }],
      advertencias: ['Incluye impuestos y solo documentos autorizados. Las notas de crédito restan.', 'Ventas menos compras no equivale a la ganancia. Consulta «Ganancia bruta del mes» para estimarla con el costo de cada producto.'],
    },
  };
}

const CONSUMIDOR_FINAL = '9999999999999';
const MAX_CLIENTES = 10;

/** Solo facturas emitidas por la empresa: sus compras no la convierten en clienta. Sin fechas, toma todo lo registrado. */
export async function mejoresClientes(tenantId: string, issuer: Issuer, args: { desde?: string; hasta?: string }, hoy = hoyEcuador()) {
  const { desde, hasta = hoy } = args;
  if (desde && desde > hasta) throw new AssistantError(422, 'Elige un período que ya haya empezado.');
  const emisor = await perfilEmisor(tenantId, issuer);
  const filas = await db.queryAll<{ identificacion: string; cliente: string | null; facturas: string | number; ventas: string | number }>(
    `SELECT COALESCE(receptor_identificacion, '') AS identificacion, MAX(receptor_razon_social) AS cliente,
       SUM(CASE WHEN tipo = '01' THEN 1 ELSE 0 END) AS facturas,
       COALESCE(SUM(CASE WHEN tipo = '04' THEN -importe_total ELSE importe_total END), 0) AS ventas
     FROM comprobantes
     WHERE tenant_id = $1 AND emisor_ruc = $2 AND tipo IN ('01', '04') AND estado IN ('AUTORIZADO', 'PROCESADO')
       AND fecha_emision >= $3 AND fecha_emision <= $4 ${sinPruebas(emisor)}
     GROUP BY COALESCE(receptor_identificacion, '')
     ORDER BY ventas DESC`,
    [tenantId, emisor.ruc, desde ?? '1900-01-01', hasta],
  );
  const total = filas.reduce((suma, fila) => suma + Number(fila.ventas), 0);
  const anonimo = (id: string) => !id || id === CONSUMIDOR_FINAL;
  const sinNombre = filas.filter(({ identificacion }) => anonimo(identificacion)).reduce((suma, fila) => suma + Number(fila.ventas), 0);
  const clientes = filas.filter(({ identificacion, ventas }) => !anonimo(identificacion) && Number(ventas) > 0);
  const periodo = desde ? `del ${tramo({ desde, hasta })}` : `registradas hasta el ${dia(hasta)}`;
  const [primero] = clientes;
  return {
    text: primero
      ? `En las ventas ${periodo}, quien más te compró es ${primero.cliente ?? primero.identificacion}: ${usd.format(Number(primero.ventas))} en ${plural(Number(primero.facturas), 'factura', 'facturas')}.`
      : `No hay ventas con un cliente identificado en las ventas ${periodo}.`,
    data: {
      data: clientes.slice(0, MAX_CLIENTES).map(({ identificacion, cliente, facturas, ventas }) => ({
        cliente: cliente ?? 'Sin nombre', identificacion, facturas: Number(facturas), ventas: Number(ventas),
        participacion: `${(Math.round((Number(ventas) / total) * 1000) / 10).toLocaleString('es-EC')} %`,
      })),
      advertencias: [
        `Ventas ${periodo}. Incluye impuestos y solo documentos autorizados. Las notas de crédito restan.`,
        ...(sinNombre > 0 ? [`${usd.format(sinNombre)} se vendieron a consumidor final y no se atribuyen a ningún cliente.`] : []),
        ...(clientes.length > MAX_CLIENTES ? [`Se muestran los ${MAX_CLIENTES} primeros de ${clientes.length} clientes.`] : []),
      ],
    },
  };
}

async function cartera(tenantId: string, tabla: 'cuentas_por_cobrar' | 'cuentas_por_pagar', limite: string) {
  const row = await db.queryOne<Record<string, string | number | null>>(
    `SELECT COALESCE(SUM(saldo_pendiente), 0) AS saldo,
       COALESCE(SUM(CASE WHEN fecha_vencimiento < $1 THEN 1 ELSE 0 END), 0) AS cuentas,
       COALESCE(SUM(CASE WHEN fecha_vencimiento < $2 THEN saldo_pendiente ELSE 0 END), 0) AS vencido
     FROM ${tabla} WHERE tenant_id = $3 AND estado IN ('PENDIENTE', 'PARCIAL', 'VENCIDO') AND saldo_pendiente > 0`,
    [limite, limite, tenantId],
  );
  return { saldo: Number(row?.saldo ?? 0), cuentas: Number(row?.cuentas ?? 0), vencido: Number(row?.vencido ?? 0) };
}

async function contar(sql: string, params: unknown[]) {
  return Number((await db.queryOne<{ total: string | number }>(sql, params))?.total ?? 0);
}

const plural = (total: number, uno: string, varios: string) => `${total} ${total === 1 ? uno : varios}`;

type Section = { figures?: AssistantHome['figures']; notices?: AssistantNotice[] };

/** Cada sección falla por separado: una consulta caída se omite y nunca se presenta como cero. */
export async function getAssistantHome(request: Request, access: AssistantAccess, hoy = hoyEcuador()): Promise<AssistantHome> {
  const { tenantId, modules } = access;
  const usaEmisor = ['documentos', 'emitir', 'configuracion', 'inventario'].some((code) => modules.has(code));
  let emisor: IssuerProfile | null = null;
  let sinRuc = false;
  let incomplete = false;
  if (usaEmisor) {
    try {
      emisor = await perfilEmisor(tenantId, await getAssistantIssuer(request, tenantId));
    } catch (error) {
      sinRuc = error instanceof AssistantError && error.status === 422;
      incomplete = !sinRuc;
    }
  }

  // El orden define la prioridad de los avisos.
  const sections: Promise<Section>[] = [];
  if (sinRuc && modules.has('configuracion')) sections.push(Promise.resolve({ notices: [{ id: 'ruc', text: 'Vincula el RUC de tu empresa para emitir y ver tus ventas.', href: '/configuracion', label: 'Vincular RUC' }] }));
  if (emisor && modules.has('configuracion')) sections.push(Promise.resolve(avisoFirma(emisor.certificado, hoy)));
  if (emisor && modules.has('emitir')) sections.push(avisoRechazados(tenantId, emisor.ruc, hoy));
  if (modules.has('control-tributario')) sections.push(avisoObligaciones(tenantId, hoy));
  if (emisor && modules.has('documentos')) sections.push(cifrasVentas(tenantId, emisor, hoy));
  if (modules.has('cuentas-por-cobrar')) sections.push(cartera(tenantId, 'cuentas_por_cobrar', hoy).then(({ saldo, cuentas, vencido }) => ({
    figures: [{ label: 'Por cobrar', value: usd.format(saldo), href: '/cuentas-por-cobrar' }],
    notices: cuentas ? [{ id: 'cobros', text: `${plural(cuentas, 'cuenta por cobrar vencida', 'cuentas por cobrar vencidas')} por ${usd.format(vencido)}.`, href: '/cuentas-por-cobrar', label: 'Ver cobros' }] : [],
  })));
  if (modules.has('cuentas-por-pagar')) sections.push(cartera(tenantId, 'cuentas_por_pagar', sumarDias(hoy, 8)).then(({ saldo, cuentas, vencido }) => ({
    figures: [{ label: 'Por pagar', value: usd.format(saldo), href: '/cuentas-por-pagar' }],
    notices: cuentas ? [{ id: 'pagos', text: `${plural(cuentas, 'cuenta por pagar vencida o que vence', 'cuentas por pagar vencidas o que vencen')} en 7 días, por ${usd.format(vencido)}.`, href: '/cuentas-por-pagar', label: 'Ver pagos' }] : [],
  })));
  if (modules.has('inventario')) sections.push(avisoInventario(tenantId));
  if (emisor && modules.has('inventario')) sections.push(avisoCompras(tenantId, emisor.ruc, hoy));

  const settled = await Promise.allSettled(sections);
  const ready = settled.flatMap((entry) => entry.status === 'fulfilled' ? [entry.value] : []);
  if (ready.length < settled.length) {
    incomplete = true;
    console.error('[asistente] Resumen incompleto', { secciones: settled.length - ready.length });
  }
  return {
    date: hoy, incomplete,
    figures: ready.flatMap(({ figures = [] }) => figures),
    notices: ready.flatMap(({ notices = [] }) => notices).slice(0, MAX_NOTICES),
  };
}

async function cifrasVentas(tenantId: string, emisor: IssuerProfile, hoy: string): Promise<Section> {
  const [diario, mensual] = await Promise.all([
    totalesPeriodo(tenantId, emisor, { desde: hoy, hasta: hoy }),
    totalesPeriodo(tenantId, emisor, { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy }),
  ]);
  return { figures: [
    { label: 'Ventas de hoy', value: usd.format(diario.ventas), href: '/documentos' },
    { label: 'Ventas del mes', value: usd.format(mensual.ventas), href: '/documentos' },
  ] };
}

function avisoFirma(certificado: string | Date | null, hoy: string): Section {
  const aviso = (text: string): Section => ({ notices: [{ id: 'firma', text, href: '/configuracion', label: 'Revisar firma' }] });
  if (!certificado) return {};
  const vence = new Date(certificado);
  if (Number.isNaN(vence.getTime())) return {};
  const fecha = hoyEcuador(vence);
  if (fecha < hoy) return aviso(`Tu firma electrónica venció el ${dia(fecha)}.`);
  if (fecha <= sumarDias(hoy, 30)) return aviso(`Tu firma electrónica vence el ${dia(fecha)}.`);
  return {};
}

async function avisoRechazados(tenantId: string, ruc: string, hoy: string): Promise<Section> {
  const total = await contar(
    `SELECT COUNT(*) AS total FROM comprobantes WHERE tenant_id = $1 AND emisor_ruc = $2 AND fecha_emision >= $3
     AND estado IN ('DEVUELTA', 'RECHAZADO', 'NO AUTORIZADO', 'NO_AUTORIZADO', 'ERROR')`, [tenantId, ruc, sumarDias(hoy, -30)],
  );
  return total ? { notices: [{ id: 'rechazados', text: `${plural(total, 'comprobante emitido no fue autorizado', 'comprobantes emitidos no fueron autorizados')} en los últimos 30 días.`, href: '/documentos', label: 'Revisar documentos' }] } : {};
}

async function avisoObligaciones(tenantId: string, hoy: string): Promise<Section> {
  const total = await contar(
    `SELECT COUNT(*) AS total FROM obligaciones_externas WHERE tenant_id = $1 AND fecha_vencimiento <= $2 AND estado IN ('PENDIENTE', 'EN_PROCESO')`,
    [tenantId, sumarDias(hoy, 7)],
  );
  return total ? { notices: [{ id: 'obligaciones', text: `${plural(total, 'obligación tributaria vencida o que vence', 'obligaciones tributarias vencidas o que vencen')} en 7 días.`, href: '/control-tributario/obligaciones', label: 'Ver obligaciones' }] } : {};
}

async function avisoInventario(tenantId: string): Promise<Section> {
  if (!await catalogoDisponible()) return {};
  const total = await contar(
    `SELECT COUNT(*) AS total FROM productos WHERE tenant_id = $1 AND activo = true AND tipo <> 'servicio' AND stock <= stock_minimo`, [tenantId],
  );
  return total ? { notices: [{ id: 'inventario', text: `${plural(total, 'producto agotado o bajo su mínimo', 'productos agotados o bajo su mínimo')}.`, href: '/inventario', label: 'Ver inventario' }] } : {};
}

async function avisoCompras(tenantId: string, ruc: string, hoy: string): Promise<Section> {
  const total = await contarComprasPendientes(tenantId, ruc, sumarDias(hoy, -30));
  return total ? { notices: [{ id: 'compras', text: `${plural(total, 'compra', 'compras')} de los últimos 30 días sin registrar en inventario.`, href: '/inventario', label: 'Registrar compras' }] } : {};
}
