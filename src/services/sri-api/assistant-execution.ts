import { NextRequest } from 'next/server';
import { assistantActions, actionModule } from './assistant-catalog';
import { AssistantError, getAssistantIssuer, type AssistantAccess } from './assistant-access';
import { calcularTotalesItems, handleAiTool, resolverClienteFactura, resolverItemsFactura } from './ai-tools';
import { calcularPosTotals, type PosSaleItem } from './pos';
import { calcularEcommerceTotals } from './ecommerce';
import { calcTotal } from '@/components/emitir/factura-calculos';
import { nombreCategoria, nombrePago } from '@/lib/gastos';
import { catalogoDisponible, CatalogoInvalido, CatalogoSinMigrar } from './catalogo-productos';
import { fetchTenantComprobantes, runAudit } from './audit-engine';
import { calculateTaxSummary } from './tax-calculator';
import { compararMeses, mejoresClientes } from './assistant-insights';
import { consultarCaja } from './caja';
import { codigoIva } from './cotizaciones';
import { consultarGanancia } from './ganancia';
import { consultarGastos } from './gastos';
import { db } from './db';

type Args = Record<string, unknown>;
type Issuer = Awaited<ReturnType<typeof getAssistantIssuer>> | null;
type ActionOutput = { text: string; href: string; html?: string; data?: unknown; jobId?: string };
const internalOrigin = 'https://assistant.internal';

export function validateAssistantAction(access: AssistantAccess, name: string, raw: unknown) {
  const action = Object.hasOwn(assistantActions, name) ? assistantActions[name] : undefined;
  if (!action) throw new AssistantError(403, 'La acción solicitada no está disponible en el asistente.');
  const parsed = action.schema.safeParse(raw ?? {});
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map(({ path }) => path.join('.')).filter(Boolean))];
    throw new AssistantError(422, fields.length ? `Revisa los datos de la solicitud: ${fields.join(', ')}.` : 'Revisa los datos de la solicitud y vuelve a intentarlo.');
  }
  const args = parsed.data;
  const requiredModule = actionModule(name, action, args);
  if (![requiredModule, ...(action.requires ?? [])].every((code) => access.modules.has(code))) throw new AssistantError(403, 'Tu rol o plan no permite esta operación.');
  const href = requiredModule === 'cuentas-por-pagar' ? '/cuentas-por-pagar' : action.href;
  return { action, args, href };
}

export async function prepareAssistantAction(request: Request, access: AssistantAccess, name: string, raw: unknown) {
  const validated = validateAssistantAction(access, name, raw);
  const { action, args } = validated;
  const issuer = action.issuer ? await getAssistantIssuer(request, access.tenantId) : null;
  const { tenantId } = access;
  const start = args.fechaDesde ?? args.desde ?? args.fechaInicioTransporte;
  const end = args.fechaHasta ?? args.hasta ?? args.fechaFinTransporte;
  if (typeof start === 'string' && typeof end === 'string' && start > end) {
    throw new AssistantError(422, 'La fecha de inicio debe ser anterior o igual a la fecha final.');
  }

  let payload = args;
  let details = describeArgs(args);
  if (name === 'emitir_factura' || name === 'emitir_nota_credito') {
    if (!access.modules.has('contactos') && !(args.cliente as Args).razonSocial) {
      throw new AssistantError(403, 'Indica la razón social del cliente. Tu rol o plan restringe la consulta de contactos.');
    }
    if (!access.modules.has('inventario') && (args.items as Args[]).some((item) => !item.precio || !item.descripcion)) {
      throw new AssistantError(403, 'Indica descripción y precio para cada línea. Tu rol o plan restringe la consulta de inventario.');
    }
    const customer = await resolverClienteFactura(tenantId, args.cliente);
    const items = await resolverItemsFactura(tenantId, args);
    if (!customer.cliente || !items.items) throw new AssistantError(422, customer.error?.text ?? items.error?.text ?? 'Completa los datos del comprobante.');
    const resolved = items.items.map(({ codigo, descripcion, cantidad, precioUnitario, ivaPorcentaje }) => ({ codigo, descripcion, cantidad, precio: precioUnitario, iva: ivaPorcentaje }));
    payload = { ...args, cliente: customer.cliente, items: resolved };
    details = [customer.cliente.razonSocial, ...resolved.map((item) => `${item.cantidad} × ${item.descripcion} a $${item.precio.toFixed(2)}`),
      `Total con impuestos: $${calcularTotalesItems(items.items).importeTotal.toFixed(2)}`,
      ...describeArgs(Object.fromEntries(Object.entries(args).filter(([field]) => !['cliente', 'items'].includes(field))))];
  }
  if (name === 'emitir_retencion' || name === 'generar_guia_remision') {
    const receiverField = name === 'emitir_retencion' ? 'sujetoRetenido' : 'destinatario';
    if (!access.modules.has('contactos') && !(args[receiverField] as Args).razonSocial) {
      throw new AssistantError(403, 'Indica el nombre del destinatario. Tu rol o plan restringe la consulta de contactos.');
    }
    const result = await resolverClienteFactura(tenantId, args[receiverField]);
    if (!result.cliente) throw new AssistantError(422, result.error?.text ?? 'Completa los datos del destinatario.');
    payload = { ...args, [receiverField]: result.cliente };
    details = describeArgs(payload);
  }
  if (name === 'registrar_venta_pos' || name === 'facturar_pedido') {
    const pos = name === 'registrar_venta_pos';
    const items = await resolveSaleItems(tenantId, args.items as { productoId: string; cantidad: number }[], pos);
    const totals = pos ? calcularPosTotals(items) : calcularEcommerceTotals(items);
    payload = { ...args, items, emisorId: issuer?.id };
    details = [...items.map((item) => `${item.cantidad} × ${item.descripcion} a $${item.precioUnitario.toFixed(2)}`),
      `Total con impuestos: $${totals.total.toFixed(2)}`,
      ...describeArgs(Object.fromEntries(Object.entries(args).filter(([field]) => field !== 'items')))];
  }
  if (name === 'crear_cotizacion') {
    const pedidos = args.items as { productoId: string; cantidad: number; precio?: number }[];
    const items = (await resolveSaleItems(tenantId, pedidos, false)).map((item, i) => ({ ...item, precioUnitario: pedidos[i].precio ?? item.precioUnitario }));
    const total = calcTotal(items.map((item) => ({ codigoPrincipal: item.codigo, descripcion: item.descripcion, cantidad: item.cantidad, precioUnitario: item.precioUnitario, descuento: 0, iva: codigoIvaValido(item.ivaPorcentaje) }))).total;
    details = [String(args.cliente), ...items.map((item) => `${item.cantidad} × ${item.descripcion} a $${item.precioUnitario.toFixed(2)}`), `Total con impuestos: $${total.toFixed(2)}`,
      ...describeArgs(Object.fromEntries(Object.entries(args).filter(([field]) => !['cliente', 'items'].includes(field))))];
  }
  if (name === 'registrar_gasto') {
    details = [String(args.descripcion), `Total: $${Number(args.total).toFixed(2)}${args.iva ? ` (IVA $${Number(args.iva).toFixed(2)})` : ''}`, `Categoría: ${nombreCategoria(String(args.categoria))}`, `Pago: ${nombrePago(String(args.pagadoCon))}`,
      ...describeArgs(Object.fromEntries(Object.entries(args).filter(([field]) => ['fecha', 'proveedor'].includes(field)))),
      ...(args.rucProveedor ? [`RUC del proveedor: ${args.rucProveedor}`] : []), ...(args.documento ? [`Documento: ${args.documento}`] : [])];
  }
  if (name === 'registrar_pago') {
    const table = args.tipoCuenta === 'PAGAR' ? 'cuentas_por_pagar' : 'cuentas_por_cobrar';
    const account = await db.queryOne<{ numero_documento: string; saldo_pendiente: number | string; estado: string }>(
      `SELECT numero_documento, saldo_pendiente, estado FROM ${table} WHERE tenant_id = $1 AND id = $2`, [tenantId, args.cuentaId],
    );
    if (!account || ['PAGADO', 'ANULADO'].includes(account.estado) || Number(account.saldo_pendiente) < Number(args.monto)) {
      throw new AssistantError(422, 'La cuenta no está disponible o el monto supera el saldo pendiente.');
    }
    details = [`Documento ${account.numero_documento}`, `Monto: $${Number(args.monto).toFixed(2)}`, `Saldo actual: $${Number(account.saldo_pendiente).toFixed(2)}`, ...describeArgs(args).filter((value) => !value.startsWith('cuenta id:') && !value.startsWith('monto:'))];
  }
  if (name === 'ajustar_inventario') {
    const product = await db.queryOne<{ nombre: string; codigo: string; stock: number }>(
      'SELECT nombre, codigo, stock FROM productos WHERE tenant_id = $1 AND id = $2 AND activo = true', [tenantId, args.productoId],
    );
    if (!product) throw new AssistantError(422, 'No encontré ese producto activo en la empresa.');
    details = [`${product.nombre} (${product.codigo})`, `Stock actual: ${product.stock}`, ...details.filter((value) => !value.startsWith('producto id:'))];
  }
  if (['reenviar_comprobante_sri', 'descargar_comprobante', 'categorizar_comprobante'].includes(name)) {
    await verifyOwnership(tenantId, String(args.claveAcceso));
  }
  if (name === 'enviar_factura_comercio') {
    const invoice = await db.queryOne<{ receptor_email: string | null; serie: string; secuencial: string }>(
      `SELECT receptor_email, serie, secuencial FROM comprobantes
       WHERE tenant_id = $1 AND clave_acceso = $2 AND origen = 'ECOMMERCE' AND estado = 'AUTORIZADO'`, [tenantId, args.claveAcceso],
    );
    if (!invoice?.receptor_email) throw new AssistantError(422, 'No encontré una factura autorizada de comercio electrónico con correo del receptor en la empresa activa.');
    details = [`Factura ${invoice.serie}-${invoice.secuencial}`, `Destino: ${invoice.receptor_email}`];
  }
  if (name === 'extraer_documentos_sri') {
    const link = await db.queryOne(
      `SELECT id FROM emisores WHERE tenant_id = $1 AND id = $2 AND clave_sri_encrypted IS NOT NULL AND clave_sri_encrypted <> ''`,
      [tenantId, issuer?.id],
    );
    if (!link) throw new AssistantError(422, 'Vincula las credenciales SRI de la empresa desde Configuración para sincronizar.');
  }
  return { ...validated, payload, issuer, details };
}

function codigoIvaValido(porcentaje: number) {
  try {
    return codigoIva(porcentaje);
  } catch (error) {
    throw error instanceof CatalogoInvalido ? new AssistantError(422, error.message) : error;
  }
}

function describeArgs(args: Args) {
  return Object.entries(args).map(([key, value]) => {
    const caption = key.replace(/([A-Z])/g, ' $1').toLowerCase();
    const content = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return `${caption}: ${content.slice(0, 700)}`;
  });
}

async function resolveSaleItems(tenantId: string, items: { productoId: string; cantidad: number }[], pos: boolean): Promise<PosSaleItem[]> {
  const visibility = pos && await catalogoDisponible() ? 'AND visible_pos = true' : '';
  const products = await Promise.all(items.map(async ({ productoId, cantidad }) => {
    const row = await db.queryOne<{ codigo: string; nombre: string; precio_unitario: string; iva_porcentaje: string }>(
      `SELECT codigo, nombre, precio_unitario, iva_porcentaje FROM productos WHERE tenant_id = $1 AND id = $2 AND activo = true ${visibility}`, [tenantId, productoId],
    );
    if (!row) throw new AssistantError(422, 'Uno de los productos ya no está disponible para la venta.');
    return { codigo: row.codigo, descripcion: row.nombre, cantidad, precioUnitario: Number(row.precio_unitario), ivaPorcentaje: Number(row.iva_porcentaje) };
  }));
  return products;
}

async function verifyOwnership(tenantId: string, clave: string) {
  const row = await db.queryOne('SELECT id FROM comprobantes WHERE tenant_id = $1 AND clave_acceso = $2', [tenantId, clave]);
  if (!row) throw new AssistantError(404, 'El comprobante no se encontró en la empresa activa.');
}

function requestHeaders(request: Request, issuer: Issuer) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  for (const header of ['authorization', 'cookie']) {
    const value = request.headers.get(header);
    if (value) headers.set(header, value);
  }
  if (issuer) headers.set('x-selected-ruc', issuer.ruc);
  return headers;
}

function visibleFields(value: unknown, fields: Set<string>): unknown {
  if (Array.isArray(value)) return value.slice(0, 15).map((row) => visibleFields(row, fields));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).filter(([field]) => fields.has(field)).map(([field, child]) => [field, visibleFields(child, fields)]));
  }
  return typeof value === 'string' ? value.slice(0, 200) : value;
}

export async function executeAssistantAction(request: Request, access: AssistantAccess, name: string, prepared: Awaited<ReturnType<typeof prepareAssistantAction>>): Promise<ActionOutput> {
  const { action, args, issuer, payload, href } = prepared;
  if (action.kind === 'guide') return { text: `${action.label} desde el módulo correspondiente.`, href };
  if (name === 'descargar_comprobante') {
    return { text: `Descarga ${args.formato === 'pdf' ? 'el RIDE' : 'el XML'} del comprobante seleccionado.`, href: `/api/sri/comprobantes/${args.claveAcceso}/${args.formato}` };
  }
  if (name === 'consultar_estado_descarga') {
    const query = `SELECT id AS "jobId", status, fecha_desde, fecha_hasta, updated_at FROM scraping_jobs WHERE tenant_id = $1`;
    if (args.jobId) {
      const job = await db.queryOne(`${query} AND id = $2`, [access.tenantId, args.jobId]);
      if (!job) throw new AssistantError(404, 'El trabajo no se encontró en la empresa activa.');
      return { text: `Este es el estado registrado del trabajo SRI ${args.jobId}.`, href, data: { data: JSON.parse(JSON.stringify(job)) as unknown } };
    }
    const jobs = await db.queryAll(`${query} ORDER BY created_at DESC LIMIT 10`, [access.tenantId]);
    return { text: jobs.length ? 'Estos son los trabajos SRI más recientes de la empresa.' : 'La empresa todavía no tiene trabajos SRI registrados.', href, data: { data: JSON.parse(JSON.stringify(jobs)) as unknown } };
  }
  if (name === 'descargar_ats') {
    const report = await db.queryOne<{ periodo: number }>("SELECT periodo FROM reportes_fiscales WHERE tenant_id = $1 AND id = $2 AND tipo = 'ATS'", [access.tenantId, args.id]);
    if (!report) throw new AssistantError(404, 'El ATS no se encontró en la empresa activa.');
    return { text: `El XML del ATS de ${report.periodo} está disponible para descargar.`, href: `/api/declaraciones/ats/${args.id}/xml` };
  }
  if (name === 'descargar_ride_guia') {
    const document = await db.queryOne("SELECT id FROM comprobantes WHERE tenant_id = $1 AND id = $2 AND tipo = '06'", [access.tenantId, args.id]);
    if (!document) throw new AssistantError(404, 'La guía no se encontró en la empresa activa.');
    return { text: 'Puedes descargar el PDF de la guía seleccionada.', href: `/api/sri/guia-remision/${args.id}/ride` };
  }
  if (name === 'comparar_meses' && issuer) {
    return { ...await compararMeses(access.tenantId, issuer, args), href };
  }
  if (name === 'mejores_clientes' && issuer) {
    return { ...await mejoresClientes(access.tenantId, issuer, args), href };
  }
  if (name === 'consultar_ganancia' && issuer) {
    try {
      return { ...await consultarGanancia(access.tenantId, issuer, args, undefined, { conGastos: access.modules.has('cuentas-por-pagar') }), href };
    } catch (error) {
      if (error instanceof CatalogoSinMigrar) throw new AssistantError(503, 'El registro de costos todavía no está habilitado en esta instalación.');
      throw error;
    }
  }
  if (name === 'consultar_caja' || name === 'consultar_gastos') {
    try {
      return { ...await (name === 'consultar_caja' ? consultarCaja(access.tenantId, access.userId) : consultarGastos(access.tenantId, args)), href };
    } catch (error) {
      if (error instanceof CatalogoSinMigrar) throw new AssistantError(503, 'Caja y gastos todavía no están habilitados en esta instalación.');
      throw error;
    }
  }
  const fiscalRange = { fechaDesde: args.desde as string | undefined, fechaHasta: args.hasta as string | undefined, soloEmpresaActiva: true };
  if (name === 'consultar_resumen_fiscal' && issuer) {
    const rows = await fetchTenantComprobantes(access.tenantId, issuer.ruc, fiscalRange);
    if (!rows.length) return { text: 'No hay comprobantes en el período indicado.', href };
    const summary = calculateTaxSummary(rows, issuer.ruc);
    return { href, text: [
      `Resumen del ${args.desde} al ${args.hasta}`,
      `Ventas: $${summary.totalVentasImporte.toFixed(2)} · IVA $${summary.totalVentasIva.toFixed(2)}`,
      `Compras deducibles: $${summary.totalComprasImporte.toFixed(2)} · IVA $${summary.totalComprasIva.toFixed(2)}`,
      `Retenciones registradas: $${summary.totalRetencionesImporte.toFixed(2)}`,
      `IVA estimado a pagar: $${summary.ivaAPagarNeto.toFixed(2)}.`,
    ].join('\n'), data: { ventas: summary.totalVentasImporte, compras: summary.totalComprasImporte, ivaAPagar: summary.ivaAPagarNeto } };
  }
  if (name === 'ejecutar_auditoria' && issuer) {
    const result = await runAudit(issuer.ruc, access.tenantId, fiscalRange);
    return { text: `Auditoría guardada. ${result.comprobantesRevisados} comprobantes revisados y ${result.alerts.length} alertas.`, href,
      data: { comprobantesRevisados: result.comprobantesRevisados, alertasDetectadas: result.alerts.length,
        alertas: result.alerts.slice(0, 10).map(({ title, risk, description }) => ({ hallazgo: title, riesgo: risk, detalle: description })) } };
  }
  if (action.endpoint) {
    const { endpoint } = action;
    const values = endpoint.payload?.(args, issuer) ?? payload;
    const payable = args.tipoCuenta === 'PAGAR' && endpoint.payablesHandler;
    const url = new URL(payable ? endpoint.path.replace('por-cobrar', 'por-pagar') : endpoint.path, internalOrigin);
    if (endpoint.method === 'GET') {
      for (const [field, value] of Object.entries(values)) if (value != null) url.searchParams.set(field, String(value));
    }
    const moduleRequest = new NextRequest(url, {
      method: endpoint.method,
      headers: requestHeaders(request, issuer),
      ...(endpoint.method === 'GET' ? {} : { body: JSON.stringify(values) }),
    });
    const run = await (payable || endpoint.handler)();
    const response = await run(moduleRequest);
    const result = await response.json().catch(() => null);
    if (!response.ok || !result || result.success === false) {
      if (response.status >= 500) throw new AssistantError(502, 'No pude verificar el resultado. Revisa el módulo antes de repetir la operación.');
      const message = result?.message ?? result?.error;
      throw new AssistantError(response.ok ? 422 : response.status, typeof message === 'string' ? message.slice(0, 300) : 'El módulo rechazó la solicitud.');
    }
    if (name === 'extraer_documentos_sri' && !result.jobId) throw new AssistantError(502, 'No pude verificar la creación del trabajo. Revisa Documentos.');
    if (name === 'recalcular_control_mensual' && !result.resultados?.mensual) throw new AssistantError(404, 'El período no tiene un control mensual registrado para recalcular.');
    const data = visibleFields(result, new Set(endpoint.fields ?? ['data','id','estado','message']));
    const jobId = typeof result.jobId === 'string' || typeof result.jobId === 'number' ? String(result.jobId) : undefined;
    return { text: jobId ? `Trabajo ${jobId} en cola. ${result.message ?? 'Consulta el progreso en Documentos.'}` : typeof result.message === 'string' ? result.message : action.kind === 'write' ? 'Se registró el cambio en el módulo.' : 'Consulta completada. Revisa los datos y abre el módulo para ver el detalle.', data, href, jobId };
  }
  let applied = false;
  let fiscalResult: { success?: boolean; estado?: string; claveAcceso?: string } | undefined;
  const result = await handleAiTool(name, {
    ...payload,
    ...(args.query ? { termino: args.query } : {}),
  }, {
    tenantId: access.tenantId,
    userRuc: issuer?.ruc ?? '',
    token: '',
    baseUrl: internalOrigin,
    request: async (url, init) => {
      const response = await dispatchFiscalHandler(request, access, issuer, url, init);
      fiscalResult = await response.clone().json().catch(() => undefined);
      applied = response.ok && !!fiscalResult && fiscalResult.success !== false;
      if (action.kind === 'write' && response.status >= 500) throw new AssistantError(502, 'No pude verificar el resultado fiscal.');
      return response;
    },
  });
  if (action.kind === 'write' && name !== 'registrar_pago' && !applied) throw new AssistantError(422, result.text);
  if (fiscalResult?.estado === 'EN_PROCESO') {
    return { text: `El SRI aún está procesando la autorización. Puedes seguir el estado desde el módulo.`, href, data: fiscalResult };
  }
  return { ...result, href, data: fiscalResult ? { estado: fiscalResult.estado, claveAcceso: fiscalResult.claveAcceso } : undefined };
}

async function dispatchFiscalHandler(request: Request, access: AssistantAccess, issuer: Issuer, url: string, init?: RequestInit) {
  const path = new URL(url).pathname;
  const moduleRequest = new NextRequest(url, { method: init?.method, body: init?.body, headers: requestHeaders(request, issuer) });
  if (path === '/api/sri/emitir') return (await import('@/app/api/sri/emitir/route')).POST(moduleRequest);
  if (path === '/api/sri/emitir/nota-credito') return (await import('@/app/api/sri/emitir/nota-credito/route')).POST(moduleRequest);
  if (path === '/api/sri/emitir/retencion') return (await import('@/app/api/sri/emitir/retencion/route')).POST(moduleRequest);
  if (path === '/api/sri/guia-remision') return (await import('@/app/api/sri/guia-remision/route')).POST(moduleRequest);
  const key = path.match(/^\/api\/sri\/(?:verificar\/(\d{49})|comprobantes\/(\d{49})\/reenviar)$/);
  if (!key) throw new AssistantError(403, 'Ruta fiscal fuera del catálogo.');
  const claveAcceso = key[1] || key[2];
  await verifyOwnership(access.tenantId, claveAcceso);
  const context = { params: Promise.resolve({ claveAcceso }) };
  if (key[1]) return (await import('@/app/api/sri/verificar/[claveAcceso]/route')).GET(moduleRequest, context);
  return (await import('@/app/api/sri/comprobantes/[claveAcceso]/reenviar/route')).POST(moduleRequest, context);
}
