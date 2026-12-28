import { downloadLink, moduleLink, resultLabel, type AssistantResult, type AssistantResultAction, type ResultCell } from '@/lib/assistant-results';

type Row = Record<string, unknown>;
const moneyFields = /^(?:monto|precio|importe|saldo|haber|debe|subtotal|ventas$|compras$|iva_|iva[A-Z]|irAPagar|impuestoCausado|creditoPendiente|totalVentas|totalCompras)/;
/** En el resto de consultas `total` es un conteo. */
const totalEsDinero = new Set(['consultar_vencimientos', 'consultar_cotizaciones', 'crear_cotizacion', 'registrar_gasto']);
const hiddenFields = new Set(['id', 'tenantId', 'tenant_id', 'claveAcceso', 'clave_acceso', 'key', 'href', 'url']);
const fiscalTypes: Record<string, string> = { '01': 'Factura', '03': 'Liquidación de compra', '04': 'Nota de crédito', '05': 'Nota de débito', '06': 'Guía de remisión', '07': 'Retención' };
const jobStates: Record<string, string> = { PENDING: 'En cola', PROCESSING: 'En proceso', COMPLETED: 'Completada', ERROR: 'Error', FAILED: 'Fallida', CANCELLED: 'Cancelada' };
const numberFormat = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' });

function object(value: unknown): Row | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : undefined;
}

function isCell(value: unknown): value is ResultCell {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

function format(key: string, value: ResultCell): string {
  if (value === null) return '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (key === 'tipoComprobante') return fiscalTypes[String(value)] ?? String(value);
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) {
    const [year, month, day] = value.slice(0, 10).split('-');
    return `${day}/${month}/${year}`;
  }
  if (String(value).trim() && moneyFields.test(key) && Number.isFinite(Number(value))) return usd.format(Number(value));
  if (typeof value === 'number') return numberFormat.format(value);
  if (key === 'status') return jobStates[value] ?? value;
  if (key === 'estado') return value.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
  return value;
}

function rowsIn(root: Row | undefined) {
  for (const key of ['data', 'buckets', 'cuentas', 'comprobantes', 'notifications', 'alertas', 'discrepancias']) {
    if (Array.isArray(root?.[key])) return (root[key] as unknown[]).map(object).filter((row): row is Row => !!row);
  }
  return undefined;
}

function numeric(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function illustrateResult({ title, name, kind, data, href, jobId, args = {}, allowedActions = [] }: {
  title: string; name: string; kind: 'read' | 'write' | 'guide'; data?: unknown; href?: string; jobId?: string; args?: Row; allowedActions?: string[];
}): AssistantResult {
  const campo = (key: string) => key === 'total' && totalEsDinero.has(name) ? 'monto' : key;
  const root = object(data);
  const detail = object(root?.data) ?? root;
  const rows = rowsIn(root) ?? rowsIn(detail);
  const total = numeric(root?.total) ?? numeric(object(root?.meta)?.total);
  const jobStatus = name === 'consultar_estado_descarga' ? detail?.status : undefined;
  const queued = !!jobId || detail?.estado === 'EN_PROCESO' || jobStatus === 'PENDING' || jobStatus === 'PROCESSING';
  const result: AssistantResult = { title, status: kind === 'guide' ? 'handoff' : queued ? 'queued' : kind === 'write' || jobStatus === 'COMPLETED' ? 'completed'
    : jobStatus === 'ERROR' || jobStatus === 'FAILED' || jobStatus === 'CANCELLED' ? 'attention' : rows?.length === 0 || root?.data === null ? 'empty' : 'result' };

  const metricSource = object(detail?.totales) ?? object(detail?.validacion) ?? object(object(detail?.resultados)?.mensual) ?? detail;
  const notes = [
    { label: 'Errores de validación', items: metricSource?.errores ?? metricSource?.errors },
    { label: 'Observaciones', items: metricSource?.advertencias ?? metricSource?.warnings },
  ].flatMap(({ label, items }) => {
    const strings = Array.isArray(items) ? items.filter((entry): entry is string => typeof entry === 'string').slice(0, 8) : [];
    return strings.length ? [{ label, items: strings }] : [];
  });
  if (notes.length) result.notes = notes;
  const metrics = Object.entries(metricSource ?? {}).filter(([key, value]) => !hiddenFields.has(key) && key !== 'message' && isCell(value) && value !== null);
  if (rows?.length && total !== undefined && !metrics.some(([key]) => key === 'total') && name !== 'consultar_vencimientos') metrics.unshift(['registros', total]);
  if (jobId && !metrics.some(([key]) => key === 'jobId')) metrics.unshift(['jobId', jobId]);
  if (metrics.length) result.metrics = metrics.slice(0, 6).map(([key, value]) => ({ label: resultLabel(key), value: format(campo(key), value as ResultCell) }));

  if (rows?.length) {
    const keys = [...new Set(rows.flatMap((row) => Object.keys(row).filter((key) => !hiddenFields.has(key) && isCell(row[key]))))].slice(0, 7);
    if (keys.length) {
      const displayed = rows.slice(0, 10);
      const rowActions = displayed.map((row) => rowAction(name, row, args, allowedActions));
      result.table = { headers: keys.map(resultLabel), rows: displayed.map((row) => keys.map((key) => isCell(row[key]) ? format(campo(key), row[key]) : '—')),
        ...(rowActions.some(Boolean) ? { rowActions } : {}), ...(name !== 'consultar_vencimientos' && total !== undefined ? { total } : {}), truncated: rows.length > displayed.length };
    }
    if (name === 'consultar_vencimientos') result.chart = rows.flatMap((row) => typeof row.label === 'string' && numeric(row.monto) !== undefined
      ? [{ label: row.label, value: Number(row.monto), display: usd.format(Number(row.monto)) }] : []);
  }
  if (name === 'consultar_resumen_fiscal') result.chart = [['Ventas', detail?.ventas], ['Compras deducibles', detail?.compras]].flatMap(([label, value]) => typeof label === 'string' && numeric(value) !== undefined
    ? [{ label, value: Number(value), display: usd.format(Number(value)) }] : []);

  if (name === 'comparar_meses' && Array.isArray(root?.grafico)) result.chart = root.grafico.map(object).flatMap((point) => typeof point?.label === 'string' && numeric(point.value) !== undefined
    ? [{ label: point.label, value: Number(point.value), display: usd.format(Number(point.value)) }] : []);

  if (href && (moduleLink(href) || downloadLink(href))) result.links = [{ href, label: downloadLink(href) ? 'Descargar archivo' : kind === 'guide' ? 'Continuar en el módulo' : 'Abrir módulo' }];
  if (jobId && /^\d+$/.test(jobId) && allowedActions.includes('consultar_estado_descarga')) result.actions = [{ name: 'consultar_estado_descarga', label: 'Consultar progreso', args: { jobId: Number(jobId) } }];
  if (name === 'guardar_ats' && numeric(detail?.id) !== undefined && allowedActions.includes('descargar_ats')) {
    result.actions = [{ name: 'descargar_ats', label: 'Obtener XML', args: { id: Number(detail?.id) } }];
  }
  if (name === 'crear_cotizacion' && typeof detail?.id === 'string') result.links = [...(result.links ?? []), { href: `/api/cotizaciones/${detail.id}/pdf`, label: 'Descargar PDF' }];
  if (name === 'crear_link_cobro' && typeof detail?.url === 'string') {
    const ruta = detail.url.match(/\/pagar\/[0-9a-f]{48}$/)?.[0];
    if (ruta) result.links = [{ href: ruta, label: 'Ver lo que verá el cliente' }, ...(result.links ?? [])];
  }
  const following = followUp(name, args);
  if (following && kind === 'read' && allowedActions.includes(following.name)) result.actions = [...(result.actions ?? []), following];
  const key = detail?.claveAcceso ?? detail?.clave_acceso;
  if (typeof key === 'string' && /^\d{49}$/.test(key) && allowedActions.includes('descargar_comprobante')) {
    result.links = [...(result.links ?? []), ...(['xml','pdf'] as const).map((format) => ({ href: `/api/sri/comprobantes/${key}/${format}`, label: format === 'xml' ? 'Descargar XML' : 'Descargar RIDE' }))];
  }
  return result;
}

function followUp(name: string, { tipoCuenta }: Row): AssistantResultAction | null {
  if (typeof tipoCuenta === 'string' && name === 'consultar_vencimientos') return { name: 'consultar_cuentas', label: 'Ver las cuentas', args: { tipoCuenta } };
  if (typeof tipoCuenta === 'string' && name === 'consultar_cuentas') return { name: 'consultar_vencimientos', label: 'Ver vencimientos por tramo', args: { tipoCuenta } };
  if (name === 'comparar_meses') return { name: 'consultar_ganancia', label: 'Ver ganancia del mes', args: {} };
  if (name === 'consultar_gastos') return { name: 'consultar_ganancia', label: 'Ver ganancia del mes', args: {} };
  if (name === 'consultar_ganancia') return { name: 'compras_por_registrar', label: 'Ver compras por registrar', args: {} };
  if (name === 'listar_ventas_pos' || name === 'consultar_resumen_fiscal') return { name: 'comparar_meses', label: 'Comparar este mes con el anterior', args: {} };
  return null;
}

function rowAction(name: string, row: Row, args: Row, allowed: string[]): AssistantResultAction | null {
  if (name === 'consultar_ats' && numeric(row.id) !== undefined && allowed.includes('descargar_ats')) {
    return { name: 'descargar_ats', label: 'Obtener XML', args: { id: Number(row.id) } };
  }
  if (name === 'consultar_guias' && typeof row.id === 'string' && allowed.includes('descargar_ride_guia')) {
    return { name: 'descargar_ride_guia', label: 'Obtener RIDE', args: { id: row.id } };
  }
  const saldo = Number(row.saldo_pendiente);
  if (name === 'consultar_cuentas' && typeof args.tipoCuenta === 'string' && typeof row.id === 'string' && saldo > 0
    && !['PAGADO', 'ANULADO'].includes(String(row.estado)) && allowed.includes('registrar_pago')) {
    return { name: 'registrar_pago', label: args.tipoCuenta === 'PAGAR' ? 'Registrar pago total' : 'Registrar cobro total', args: { tipoCuenta: args.tipoCuenta, cuentaId: row.id, monto: saldo } };
  }
  if (name === 'consultar_estado_descarga' && numeric(row.jobId) !== undefined) {
    return { name, label: 'Ver progreso', args: { jobId: Number(row.jobId) } };
  }
  return null;
}
