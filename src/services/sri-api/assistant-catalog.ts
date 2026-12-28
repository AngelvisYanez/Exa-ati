import { NextRequest } from 'next/server';
import { z } from 'zod';
import { CATEGORIAS_GASTO, PAGADO_CON } from '@/lib/gastos';
import type { ModuleCode } from '@/lib/modules-catalog';
import type { AssistantAccess } from './assistant-access';

type Args = Record<string, unknown>;
type Handler = (request: NextRequest) => Promise<Response>;
type Endpoint = {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT';
  path: string;
  handler: () => Promise<Handler>;
  payablesHandler?: () => Promise<Handler>;
  fields?: readonly string[];
  payload?: (args: Args, issuer: { id: string; ruc: string } | null) => Args;
};

type Action = {
  module: ModuleCode;
  label: string;
  href: string;
  kind: 'read' | 'write' | 'guide';
  schema: z.ZodType<Args>;
  issuer?: boolean;
  /** Módulos adicionales al principal. */
  requires?: readonly ModuleCode[];
  endpoint?: Endpoint;
};

const label = z.string().trim().min(1).max(180);
const note = z.string().trim().max(300);
const code = z.string().trim().min(1).max(64);
const date = z.iso.date();
const period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe('Formato AAAA-MM. Ejemplo 2026-12.');
const amount = z.number().positive().max(100_000_000);
const number = z.number().nonnegative().max(100_000_000);
const identification = z.string().trim().min(3).max(20);
const key = z.string().regex(/^\d{49}$/);
const customer = z.strictObject({ identificacion: identification, razonSocial: label.optional(), tipoIdentificacion: code.optional(), email: z.email().optional() });
const item = z.strictObject({ codigo: code.optional(), descripcion: label.optional(), cantidad: amount, precio: number.optional(), iva: number.optional() });
const invoice = { cliente: customer, items: z.array(item).min(1).max(30) };
const empty = z.strictObject({});
const range = z.strictObject({ desde: date.optional(), hasta: date.optional() });
const periodic = z.strictObject({ periodo: period });
const account = z.strictObject({ tipoCuenta: z.enum(['COBRAR', 'PAGAR']), estado: code.optional(), identificacion: identification.optional() });
const productFields = ['data','id','codigo','nombre','precio_unitario','iva_porcentaje','stock','tipo','categoria_id','categoria_nombre','activo'];
const accountFields = ['data','total','id','numero_documento','cliente_nombre','proveedor_nombre','saldo_pendiente','monto_total','estado','fecha_vencimiento'];
const ageFields = ['buckets','key','label','monto','cuentas','total'];
const invoiceFields = ['data','meta','total','id','estado','fecha_emision','importe_total','clave_acceso','secuencial','serie','receptor_razon_social'];
const posItems = z.array(z.strictObject({ productoId: z.uuid(), cantidad: amount })).min(1).max(30);
const compactPeriod = (args: Args) => ({ ...args, periodo: String(args.periodo).replace('-', '') });
const compactOptionalPeriod = (args: Args) => args.periodo ? compactPeriod(args) : args;
const fiscalRange = ({ desde, hasta }: Args) => ({ fechaDesde: desde, fechaHasta: hasta });
const accountEdit = z.strictObject({ tipoCuenta: z.enum(['COBRAR','PAGAR']), id: z.uuid(), fechaVencimiento: date.optional(), notas: note.optional(), numeroDocumento: code.optional() });
const year = z.number().int().min(2000).max(2100);

function withId(handler: (request: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>): Handler {
  return async (request) => {
    const { id } = await request.clone().json();
    return handler(request, { params: Promise.resolve({ id }) });
  };
}

function operation(module: ModuleCode, label: string, href: string, kind: 'read' | 'write', schema: Action['schema'], options: Pick<Action, 'endpoint' | 'issuer' | 'requires'> = {}): Action {
  return { module, label, href, kind, schema, ...options };
}

function guide(module: ModuleCode, label: string, href: string): Action {
  return { module, label, href, kind: 'guide', schema: empty };
}

function api(method: Endpoint['method'], path: string, handler: Endpoint['handler'], fields?: Endpoint['fields'], payload?: Endpoint['payload']) {
  return { endpoint: { method, path, handler, fields, payload } };
}

export const assistantActions: Readonly<Record<string, Action>> = {
  listar_documentos: operation('documentos', 'Consultar comprobantes electrónicos', '/documentos', 'read', range,
    api('GET', '/api/sri/comprobantes', async () => (await import('@/app/api/sri/comprobantes/route')).GET,
      ['data','comprobantes','id','fechaEmision','estado','tipoComprobante','importeTotal','claveAcceso','secuencial','receptorRazonSocial','serie'],
      ({ desde, hasta }) => ({ fechaDesde: desde, fechaHasta: hasta, limit: 15, soloEmpresaActiva: true }))),
  comparar_meses: operation('documentos', 'Comparar las ventas y compras de dos meses', '/documentos', 'read',
    z.strictObject({ periodo: period.optional(), comparadoCon: period.optional() }), { issuer: true }),
  consultar_ganancia: operation('inventario', 'Ganancia bruta y neta del mes y productos que más ganan', '/inventario', 'read',
    z.strictObject({ periodo: period.optional() }), { issuer: true, requires: ['documentos'] }),
  extraer_documentos_sri: operation('documentos', 'Sincronizar comprobantes del SRI', '/documentos', 'write',
    z.strictObject({ fechaDesde: date, fechaHasta: date, tipoComprobante: z.enum(['1','2','3','4','6','todos']).optional(), direccion: z.enum(['recibidos','emitidos','ambos']).optional() }),
    { issuer: true, ...api('POST', '/api/sri/scraping', async () => (await import('@/app/api/sri/scraping/route')).POST, ['jobId','message'],
      (args, issuer) => ({ ruc: issuer?.ruc, fecha_desde: args.fechaDesde, fecha_hasta: args.fechaHasta, tipo_comprobante: args.tipoComprobante ?? 'todos', action_type: args.direccion === 'emitidos' ? 'DOWNLOAD_EMITTED' : args.direccion === 'ambos' ? 'DOWNLOAD_BOTH' : 'DOWNLOAD_RECEIVED' })) }),
  consultar_estado_descarga: operation('documentos', 'Consultar estado de la descarga SRI', '/documentos', 'read', z.strictObject({ jobId: z.number().int().positive().optional() })),
  cancelar_descarga_sri: operation('documentos', 'Cancelar una descarga de documentos SRI', '/documentos', 'write',
    z.strictObject({ jobId: z.number().int().positive() }),
    api('PATCH', '/api/sri/scraping', async () => (await import('@/app/api/sri/scraping/route')).PATCH)),
  descargar_comprobante: operation('documentos', 'Abrir la descarga del XML o RIDE de un comprobante de la empresa', '/documentos', 'read',
    z.strictObject({ claveAcceso: key, formato: z.enum(['xml', 'pdf']) })),
  categorizar_comprobante: operation('documentos', 'Cambiar la categoría de un comprobante', '/documentos', 'write',
    z.strictObject({ claveAcceso: key, categoria: label }),
    api('PUT', '/api/sri/comprobantes/categorize', async () => async (request) => {
      const { claveAcceso } = await request.clone().json();
      return (await import('@/app/api/sri/comprobantes/[claveAcceso]/categorize/route')).PUT(request, { params: Promise.resolve({ claveAcceso }) });
    })),
  verificar_comprobante: operation('documentos', 'Verificar comprobante en el SRI', '/documentos', 'read', z.strictObject({ claveAcceso: key })),
  importar_o_descargar_archivos: guide('documentos', 'Importar XML o descargar XML, RIDE y reportes', '/documentos'),
  emitir_factura: operation('emitir', 'Emitir una factura electrónica', '/emitir', 'write',
    z.strictObject({ ...invoice, fechaEmision: date.optional(), formaPago: code.optional(), plazo: z.number().int().nonnegative().max(3650).optional() }), { issuer: true }),
  emitir_nota_credito: operation('emitir', 'Emitir una nota de crédito', '/emitir', 'write',
    z.strictObject({ ...invoice, docModificado: z.strictObject({ numero: code, fecha: date, tipo: code.optional() }), motivo: note.min(1) }), { issuer: true }),
  emitir_retencion: operation('emitir', 'Emitir una retención electrónica', '/emitir', 'write',
    z.strictObject({ sujetoRetenido: customer, periodoFiscal: period, impuestos: z.array(z.strictObject({ codigo: z.enum(['1','2']), codigoRetencion: code, baseImponible: amount, porcentajeRetener: number.optional(), valorRetenido: number, numDocSustento: code, fechaEmisionDocSustento: date, codDocSustento: code.optional() })).min(1).max(30) }), { issuer: true }),
  reenviar_comprobante_sri: operation('emitir', 'Reenviar un comprobante al SRI', '/emitir', 'write', z.strictObject({ claveAcceso: key })),
  consultar_cotizaciones: operation('emitir', 'Consultar cotizaciones hechas a clientes y su estado', '/cotizaciones', 'read', z.strictObject({ query: label.optional() }),
    api('GET', '/api/cotizaciones', async () => (await import('@/app/api/cotizaciones/route')).GET, ['data','numero','fecha','validaHasta','cliente','total','estado','factura'], ({ query }) => ({ termino: query }))),
  crear_cotizacion: operation('emitir', 'Crear una cotización para un cliente con productos del inventario', '/cotizaciones', 'write',
    z.strictObject({ cliente: label, tipoIdentificacion: z.enum(['04','05','06','08']).optional(), identificacion: identification.optional(), email: z.email().optional(), validaHasta: date.optional(), notas: note.optional(),
      items: z.array(z.strictObject({ productoId: z.uuid(), cantidad: amount, precio: amount.optional() })).min(1).max(30) }),
    { requires: ['inventario'], ...api('POST', '/api/cotizaciones', async () => (await import('@/app/api/cotizaciones/route')).POST, ['data','id','numero','total'],
      ({ items, ...args }) => ({ ...args, lineas: (items as { productoId: string; cantidad: number; precio?: number }[]).map(({ precio, ...linea }) => ({ ...linea, ...(precio ? { precioUnitario: precio } : {}) })) })) }),
  facturar_cotizacion: guide('emitir', 'Editar, aceptar, descargar o facturar una cotización', '/cotizaciones'),
  emitir_otros_comprobantes: guide('emitir', 'Emitir liquidaciones de compra, notas de débito y otros comprobantes', '/emitir'),
  buscar_contactos: operation('contactos', 'Buscar contactos por nombre o identificación', '/contactos', 'read', z.strictObject({ query: label.optional() }),
    api('GET', '/api/contactos', async () => (await import('@/app/api/contactos/route')).GET, ['data','id','razonSocial','identificacion','tipoIdentificacion','esCliente','esProveedor','activo'], ({ query }) => ({ search: query, activo: true }))),
  crear_contacto: operation('contactos', 'Crear un contacto', '/contactos', 'write',
    z.strictObject({ tipoIdentificacion: z.enum(['04','05','06','08']), identificacion: identification, razonSocial: label, email: z.email().optional(), telefono: code.optional(), direccion: label.optional(), esCliente: z.boolean().optional(), esProveedor: z.boolean().optional() }),
    api('POST', '/api/contactos', async () => (await import('@/app/api/contactos/route')).POST)),
  editar_contactos: guide('contactos', 'Editar contactos y consultar su ficha', '/contactos'),
  actualizar_contacto: operation('contactos', 'Actualizar datos de un contacto existente', '/contactos', 'write',
    z.strictObject({ id: z.uuid(), razonSocial: label.optional(), email: z.email().optional(), telefono: code.optional(), direccion: label.optional(), esCliente: z.boolean().optional(), esProveedor: z.boolean().optional() }),
    api('PUT', '/api/contactos', async () => async (request) => {
      const { id } = await request.clone().json();
      return (await import('@/app/api/contactos/[id]/route')).PUT(request, { params: Promise.resolve({ id }) });
    })),
  listar_productos: operation('inventario', 'Consultar productos, precios y stock', '/inventario', 'read', z.strictObject({ query: label.optional(), estado: z.enum(['disponible','bajo','agotado']).optional() }),
    api('GET', '/api/ecommerce/productos', async () => (await import('@/app/api/ecommerce/productos/route')).GET, productFields, ({ query, estado }) => ({ termino: query, estado, activo: true }))),
  crear_producto: operation('inventario', 'Crear un producto o servicio', '/inventario', 'write',
    z.strictObject({ codigo: code, nombre: label, precioUnitario: number, categoriaId: z.uuid(), tipo: z.enum(['producto','servicio']).optional(), stock: number.optional(), ivaPorcentaje: number.optional(), descripcion: note.optional() }),
    api('POST', '/api/ecommerce/productos', async () => (await import('@/app/api/ecommerce/productos/route')).POST)),
  categorias_inventario: operation('inventario', 'Consultar categorías de inventario', '/inventario', 'read', empty,
    api('GET', '/api/inventario/categorias', async () => (await import('@/app/api/inventario/categorias/route')).GET, ['data','id','nombre','codigo','activo'])),
  crear_categoria: operation('inventario', 'Crear una categoría de inventario', '/inventario', 'write', z.strictObject({ nombre: label }),
    api('POST', '/api/inventario/categorias', async () => (await import('@/app/api/inventario/categorias/route')).POST, ['data','id','nombre'])),
  actualizar_producto: operation('inventario', 'Actualizar precio o ficha de un producto', '/inventario', 'write',
    z.strictObject({ id: z.uuid(), nombre: label.optional(), precioUnitario: number.optional(), descripcion: note.optional(), categoriaId: z.uuid().optional(), ivaPorcentaje: number.optional(), visiblePos: z.boolean().optional() }),
    api('PUT', '/api/ecommerce/productos', async () => async (request) => {
      const { id } = await request.clone().json();
      return (await import('@/app/api/ecommerce/productos/[id]/route')).PUT(request, { params: Promise.resolve({ id }) });
    })),
  compras_por_registrar: operation('inventario', 'Consultar facturas de compra pendientes de registrar en inventario', '/inventario', 'read', empty,
    { issuer: true, ...api('GET', '/api/inventario/compras', async () => (await import('@/app/api/inventario/compras/route')).GET, ['data','fecha','proveedor','numero','importe']) }),
  registrar_compra: guide('inventario', 'Registrar una compra en inventario y actualizar costos', '/inventario'),
  consultar_kardex: operation('inventario', 'Consultar movimientos de inventario y kardex', '/inventario', 'read', z.strictObject({ productoId: z.uuid() }),
    api('GET', '/api/inventario/movimientos', async () => (await import('@/app/api/inventario/movimientos/route')).GET, ['data','id','tipo','cantidad','stock_antes','stock_despues','fecha','created_at','codigo','nombre','motivo','producto_codigo','producto_nombre'])),
  ajustar_inventario: operation('inventario', 'Registrar un movimiento de inventario', '/inventario', 'write',
    z.strictObject({ productoId: z.uuid(), tipo: z.enum(['ENTRADA','SALIDA','AJUSTE']), cantidad: amount, motivo: note.optional() }),
    api('POST', '/api/inventario/movimientos', async () => (await import('@/app/api/inventario/movimientos/route')).POST, ['data','id','stockAnterior','stockNuevo','stock_antes','stock_despues'])),
  gestionar_inventario: guide('inventario', 'Editar productos, servicios y categorías de inventario', '/inventario'),
  consultar_cuentas: operation('cuentas-por-cobrar', 'Consultar cuentas por cobrar o pagar', '/cuentas-por-cobrar', 'read', account,
    { endpoint: { method: 'GET', path: '/api/cuentas-por-cobrar', handler: async () => (await import('@/app/api/cuentas-por-cobrar/route')).GET,
      payablesHandler: async () => (await import('@/app/api/cuentas-por-pagar/route')).GET, fields: accountFields,
      payload: ({ estado, identificacion }) => ({ estado, identificacion, limite: 15 }) } }),
  consultar_vencimientos: operation('cuentas-por-cobrar', 'Consultar vencimientos de cartera por cobrar o pagar', '/cuentas-por-cobrar', 'read',
    z.strictObject({ tipoCuenta: z.enum(['COBRAR', 'PAGAR']) }),
    { endpoint: { method: 'GET', path: '/api/cuentas-por-cobrar/aging', handler: async () => (await import('@/app/api/cuentas-por-cobrar/aging/route')).GET,
      payablesHandler: async () => (await import('@/app/api/cuentas-por-pagar/aging/route')).GET, fields: ageFields, payload: () => ({}) } }),
  registrar_pago: operation('cuentas-por-cobrar', 'Registrar un cobro o pago', '/cuentas-por-cobrar', 'write',
    z.strictObject({ tipoCuenta: z.enum(['COBRAR','PAGAR']), monto: amount, cuentaId: z.uuid(), fecha: date.optional(), metodoPago: code.optional(), referencia: code.optional() })),
  crear_link_cobro: operation('cuentas-por-cobrar', 'Crear un link para que el cliente pague una cuenta por cobrar con tarjeta (BENDO)', '/cuentas-por-cobrar', 'write',
    z.strictObject({ cuentaId: z.uuid(), monto: amount.optional().describe('Si se omite, cobra todo el saldo.'), dias: z.number().int().min(1).max(90).optional().describe('Días de vigencia. Por defecto 7.') }),
    api('POST', '/api/cuentas-por-cobrar/links', async () => withId((await import('@/app/api/cuentas-por-cobrar/[id]/links/route')).POST), ['data','url','monto','venceEn'],
      ({ cuentaId, ...args }) => ({ id: cuentaId, ...args }))),
  gestionar_links_cobro: guide('cuentas-por-cobrar', 'Conectar la cuenta BENDO de la empresa, verificar o anular links de cobro', '/cuentas-por-cobrar'),
  gestionar_cuentas_cobrar: guide('cuentas-por-cobrar', 'Crear y editar cuentas por cobrar y revisar pagos', '/cuentas-por-cobrar'),
  gestionar_cuentas_pagar: guide('cuentas-por-pagar', 'Crear y editar cuentas por pagar y revisar pagos', '/cuentas-por-pagar'),
  crear_cuenta: operation('cuentas-por-cobrar', 'Crear una cuenta por cobrar o pagar', '/cuentas-por-cobrar', 'write',
    z.strictObject({ tipoCuenta: z.enum(['COBRAR','PAGAR']), identificacion: identification, nombre: label, monto: amount, fechaEmision: date, fechaVencimiento: date.optional(), numeroDocumento: code.optional(), notas: note.optional() }),
    { endpoint: { method: 'POST', path: '/api/cuentas-por-cobrar', handler: async () => (await import('@/app/api/cuentas-por-cobrar/route')).POST,
      payablesHandler: async () => (await import('@/app/api/cuentas-por-pagar/route')).POST, fields: accountFields } }),
  actualizar_cuenta: operation('cuentas-por-cobrar', 'Editar vencimiento, referencia o notas de una cuenta', '/cuentas-por-cobrar', 'write', accountEdit,
    { endpoint: { method: 'PUT', path: '/api/cuentas-por-cobrar', handler: async () => withId((await import('@/app/api/cuentas-por-cobrar/[id]/route')).PUT),
      payablesHandler: async () => withId((await import('@/app/api/cuentas-por-pagar/[id]/route')).PUT) } }),
  consultar_gastos: operation('cuentas-por-pagar', 'Consultar los gastos registrados del mes por categoría', '/gastos', 'read', z.strictObject({ periodo: period.optional() })),
  registrar_gasto: operation('cuentas-por-pagar', 'Registrar un gasto del negocio que no sea mercadería para vender', '/gastos', 'write',
    z.strictObject({ descripcion: label, categoria: z.enum(CATEGORIAS_GASTO.map(({ codigo }) => codigo)), total: amount.describe('Total pagado, con IVA.'), iva: number.optional().describe('Solo si el usuario indica el IVA.'),
      pagadoCon: z.enum(PAGADO_CON.map(({ codigo }) => codigo)).describe('CAJA descuenta el efectivo de la caja abierta del usuario.'), fecha: date.optional(), proveedor: label.optional() }),
    api('POST', '/api/gastos', async () => (await import('@/app/api/gastos/route')).POST, ['data','total'])),
  gestionar_gastos: guide('cuentas-por-pagar', 'Registrar un gasto desde una factura recibida o anular un gasto', '/gastos'),
  consultar_caja: operation('pos', 'Consultar el efectivo que debería haber en mi caja abierta', '/punto-de-venta/caja', 'read', empty),
  gestionar_caja: guide('pos', 'Abrir o cerrar mi caja y registrar ingresos o retiros de efectivo', '/punto-de-venta/caja'),
  listar_productos_pos: operation('pos', 'Buscar productos habilitados en punto de venta', '/punto-de-venta', 'read', z.strictObject({ query: label.optional() }),
    api('GET', '/api/ecommerce/productos', async () => (await import('@/app/api/ecommerce/productos/route')).GET, productFields, ({ query }) => ({ termino: query, activo: true, pos: true }))),
  listar_ventas_pos: operation('pos', 'Consultar ventas del punto de venta', '/punto-de-venta/ventas', 'read', range,
    api('GET', '/api/sri/pos', async () => (await import('@/app/api/sri/pos/route')).GET, invoiceFields,
      (args) => ({ ...fiscalRange(args), limit: 15, soloEmpresaActiva: true }))),
  registrar_venta_pos: operation('pos', 'Registrar una venta de punto de venta', '/punto-de-venta', 'write',
    z.strictObject({ items: posItems, formaPago: z.enum(['01','02','03','19','20']).optional() }),
    { issuer: true, ...api('POST', '/api/sri/pos', async () => (await import('@/app/api/sri/pos/route')).POST, ['id','claveAcceso']) }),
  operar_caja_pos: guide('pos', 'Abrir el punto de venta para seleccionar cliente, descuentos y forma de pago', '/punto-de-venta'),
  consultar_comercio: operation('ecommerce', 'Consultar facturas de comercio electrónico', '/comercio', 'read', range,
    api('GET', '/api/ecommerce/invoices', async () => (await import('@/app/api/ecommerce/invoices/route')).GET, invoiceFields,
      (args) => ({ ...fiscalRange(args), limit: 15, soloEmpresaActiva: true }))),
  facturar_pedido: operation('ecommerce', 'Facturar un pedido de comercio electrónico', '/comercio/facturar', 'write',
    z.strictObject({ pedidoId: code.optional(), cliente: z.strictObject({ identificacion: identification, razonSocial: label, tipoIdentificacion: z.enum(['04','05','06','08']), email: z.email() }), items: posItems, formaPago: code.optional(), plazo: z.number().int().nonnegative().max(3650).optional() }),
    { issuer: true, ...api('POST', '/api/ecommerce/invoices', async () => (await import('@/app/api/ecommerce/invoices/route')).POST, ['id','claveAcceso']) }),
  gestionar_comercio: guide('ecommerce', 'Facturar pedidos de comercio electrónico y enviar facturas', '/comercio/facturar'),
  enviar_factura_comercio: operation('ecommerce', 'Enviar por correo una factura de comercio electrónico', '/comercio', 'write', z.strictObject({ claveAcceso: key }),
    api('POST', '/api/ecommerce/invoices/send-email', async () => async (request) => {
      const { claveAcceso } = await request.clone().json();
      return (await import('@/app/api/ecommerce/invoices/[id]/send-email/route')).POST(request, { params: Promise.resolve({ id: claveAcceso }) });
    }, ['message'])),
  consultar_guias: operation('guias-remision', 'Consultar guías de remisión', '/guias-remision', 'read', range,
    api('GET', '/api/sri/guia-remision', async () => (await import('@/app/api/sri/guia-remision/route')).GET, ['data','guias','id','estado','claveAcceso','secuencial','placa','fechaEmision'], fiscalRange)),
  generar_guia_remision: operation('guias-remision', 'Emitir una guía de remisión', '/guias-remision', 'write',
    z.strictObject({ destinatario: customer, transportistaRuc: identification, transportistaRazonSocial: label, placa: code, motivoTraslado: label,
      direccionPartida: label, direccionLlegada: label, fechaInicioTransporte: date, fechaFinTransporte: date,
      items: z.array(z.strictObject({ codigo: code, descripcion: label, cantidad: amount })).min(1).max(30) }), { issuer: true }),
  gestionar_guias: guide('guias-remision', 'Preparar, emitir o descargar una guía de remisión', '/guias-remision/nueva'),
  descargar_ride_guia: operation('guias-remision', 'Descargar el RIDE de una guía de remisión', '/guias-remision', 'read', z.strictObject({ id: z.uuid() })),
  consultar_transportistas: operation('transportistas', 'Consultar transportistas', '/transportistas', 'read', empty,
    api('GET', '/api/transportistas', async () => (await import('@/app/api/transportistas/route')).GET, ['data','id','ruc','razonSocial','placa','activo'])),
  crear_transportista: operation('transportistas', 'Registrar un transportista', '/transportistas', 'write',
    z.strictObject({ ruc: identification, razonSocial: label, tipoIdentificacion: z.enum(['04','05','06']).optional(), placa: code.optional(), direccion: label.optional(), telefono: code.optional(), email: z.email().optional() }),
    api('POST', '/api/transportistas', async () => (await import('@/app/api/transportistas/route')).POST)),
  actualizar_transportista: operation('transportistas', 'Actualizar los datos de un transportista', '/transportistas', 'write',
    z.strictObject({ id: z.uuid(), razonSocial: label.optional(), placa: code.optional(), direccion: label.optional(), telefono: code.optional(), email: z.email().optional(), activo: z.boolean().optional() }),
    api('PUT', '/api/transportistas', async () => withId((await import('@/app/api/transportistas/[id]/route')).PUT))),
  consultar_asientos: operation('contabilidad', 'Consultar asientos del libro diario', '/contabilidad/diario', 'read', range,
    api('GET', '/api/contabilidad/asientos', async () => (await import('@/app/api/contabilidad/asientos/route')).GET, ['data','id','fecha','glosa','origen','lineas','debe','haber','cuenta_codigo','cuenta_nombre'])),
  consultar_balance: operation('contabilidad', 'Consultar balance de comprobación', '/contabilidad/balance', 'read', range,
    api('GET', '/api/contabilidad/balance', async () => (await import('@/app/api/contabilidad/balance/route')).GET, ['data','cuentas','cuentaCodigo','cuentaNombre','debe','haber','saldo','totales','cuadra'])),
  generar_asientos: operation('contabilidad', 'Generar asientos desde comprobantes del período', '/contabilidad/diario', 'write', periodic,
    api('POST', '/api/contabilidad/asientos/generar', async () => (await import('@/app/api/contabilidad/asientos/generar/route')).POST, ['data','periodo','generados','omitidos','errores','message'], compactPeriod)),
  consultar_plan_cuentas: operation('contabilidad', 'Consultar el plan de cuentas', '/contabilidad/plan-cuentas', 'read', empty,
    api('GET', '/api/contabilidad/plan-cuentas', async () => (await import('@/app/api/contabilidad/plan-cuentas/route')).GET, ['data','id','codigo','nombre','nivel','tipo','activo','permiteMovimiento'])),
  crear_cuenta_contable: operation('contabilidad', 'Crear una cuenta del plan contable', '/contabilidad/plan-cuentas', 'write',
    z.strictObject({ codigo: code, nombre: label, nivel: z.number().int().min(1).max(15), tipo: z.enum(['ACTIVO','PASIVO','PATRIMONIO','INGRESO','GASTO','COSTO']), cuentaPadreId: z.uuid().optional(), esAuxiliar: z.boolean().optional(), permiteMovimiento: z.boolean().optional() }),
    api('POST', '/api/contabilidad/plan-cuentas', async () => (await import('@/app/api/contabilidad/plan-cuentas/route')).POST, ['data','id','codigo','nombre','nivel','tipo'])),
  gestionar_plan_cuentas: guide('contabilidad', 'Gestionar plan de cuentas y catálogos contables', '/contabilidad/plan-cuentas'),
  gestionar_impuestos_contables: guide('contabilidad', 'Gestionar impuestos y posiciones fiscales', '/contabilidad/impuestos'),
  consultar_obligaciones: operation('control-tributario', 'Consultar obligaciones tributarias', '/control-tributario/obligaciones', 'read', z.strictObject({ estado: code.optional() }),
    api('GET', '/api/control-tributario/obligaciones', async () => (await import('@/app/api/control-tributario/obligaciones/route')).GET, ['data','id','periodo','estado','nombre','tipo','fechaVencimiento','fecha_vencimiento','obligaciones'])),
  proyeccion_fiscal: operation('control-tributario', 'Calcular proyección fiscal con datos de la empresa', '/control-tributario', 'read', z.strictObject({ meses: z.number().int().min(1).max(12).optional() }), { issuer: true }),
  consultar_resumen_fiscal: operation('control-tributario', 'Consultar compras, ventas, retenciones e IVA del período', '/control-tributario', 'read',
    z.strictObject({ desde: date, hasta: date }), { issuer: true }),
  gestionar_control_tributario: guide('control-tributario', 'Preparar impuestos mensuales, conciliación, planillas IESS o resumen de renta', '/control-tributario'),
  consultar_control_mensual: operation('control-tributario', 'Consultar control tributario mensual', '/control-tributario/mensual', 'read', periodic,
    { issuer: true, ...api('GET', '/api/control-tributario/mensual', async () => (await import('@/app/api/control-tributario/mensual/route')).GET, ['data','periodo','estado','ivaVentas','ivaCompras','ivaAPagar','total_ventas','total_compras','iva_pagar'], (args, issuer) => ({ ...compactPeriod(args), ruc: issuer?.ruc })) }),
  conciliar_periodo: operation('control-tributario', 'Conciliar comprobantes del SRI con contabilidad', '/control-tributario/mensual', 'read', periodic,
    api('GET', '/api/control-tributario/conciliar', async () => (await import('@/app/api/control-tributario/conciliar/route')).GET, ['data','periodo','saludTributariaPct','totalComprobantesSri','totalVentasSri','totalComprasSri','discrepancias','severity','descripcion','diferencia','recomendacion'], compactPeriod)),
  recalcular_control_mensual: operation('control-tributario', 'Recalcular el control tributario mensual registrado', '/control-tributario/mensual', 'write', periodic,
    { issuer: true, ...api('POST', '/api/control-tributario/recalcular', async () => (await import('@/app/api/control-tributario/recalcular/route')).POST, ['resultados','mensual','ivaCausado','ivaAPagar','creditoPendiente'], (args, issuer) => ({ modulo: 'mensual', periodo: Number(compactPeriod(args).periodo), ruc: issuer?.ruc })) }),
  consultar_resumen_ir: operation('control-tributario', 'Consultar el resumen anual del impuesto a la renta', '/control-tributario/resumen-ir', 'read', z.strictObject({ anio: year }),
    { issuer: true, ...api('GET', '/api/control-tributario/resumen-ir', async () => (await import('@/app/api/control-tributario/resumen-ir/route')).GET, ['data','anio','estado','ingresos_gravados','costos_gastos','base_imponible','impuesto_causado','ir_a_pagar','saldo_a_favor'], (args, issuer) => ({ ...args, ruc: issuer?.ruc })) }),
  consultar_planillas_iess: operation('control-tributario', 'Consultar las planillas IESS de un período', '/control-tributario/planillas-iess', 'read', periodic,
    api('GET', '/api/control-tributario/planillas', async () => (await import('@/app/api/control-tributario/planillas/route')).GET, ['data','periodo','nombre_completo','sueldo','aporte_individual','aporte_patronal','estado'], compactPeriod)),
  preparar_ats: operation('declaraciones', 'Preparar y validar el ATS de un período', '/declaraciones/ats/nuevo', 'read', periodic,
    api('POST', '/api/declaraciones/ats/generar', async () => (await import('@/app/api/declaraciones/ats/generar/route')).POST, ['validacion','valid','valido','errores','advertencias','errors','warnings','message'])),
  gestionar_ats: guide('declaraciones', 'Guardar y descargar el XML de un ATS', '/declaraciones/ats'),
  guardar_ats: operation('declaraciones', 'Guardar el ATS generado de un período', '/declaraciones/ats', 'write', periodic,
    api('POST', '/api/declaraciones/ats', async () => (await import('@/app/api/declaraciones/ats/route')).POST, ['data','id','periodo','tipo','estado','fechaGeneracion'])),
  consultar_ats: operation('declaraciones', 'Consultar los ATS guardados', '/declaraciones/ats', 'read', z.strictObject({ periodo: period.optional() }),
    api('GET', '/api/declaraciones/ats', async () => (await import('@/app/api/declaraciones/ats/route')).GET, ['data','id','periodo','tipo','estado','fechaGeneracion'], compactOptionalPeriod)),
  descargar_ats: operation('declaraciones', 'Descargar el XML de un ATS guardado', '/declaraciones/ats', 'read', z.strictObject({ id: z.number().int().positive() })),
  preparar_declaracion: guide('declaraciones', 'Revisar formularios, confirmar OTP o continuar la presentación de una declaración', '/declaraciones/presentar'),
  gestionar_reportes: guide('declaraciones', 'Crear o exportar reportes de declaraciones', '/declaraciones/reportes'),
  consultar_reportes_fiscales: operation('declaraciones', 'Consultar reportes fiscales generados', '/declaraciones/reportes', 'read', z.strictObject({ periodo: period.optional(), tipo: z.enum(['103','104']).optional() }),
    api('GET', '/api/declaraciones/reportes', async () => (await import('@/app/api/declaraciones/reportes/route')).GET, ['data','id','tipo','periodo','estado','fechaGeneracion'], compactOptionalPeriod)),
  generar_reporte_fiscal: operation('declaraciones', 'Generar un reporte fiscal 103 o 104', '/declaraciones/reportes', 'write',
    z.strictObject({ tipo: z.enum(['103','104']), periodo: period }),
    api('POST', '/api/declaraciones/reportes', async () => (await import('@/app/api/declaraciones/reportes/route')).POST, ['data','id','tipo','periodo','estado','fechaGeneracion'], compactPeriod)),
  revisar_presentaciones: guide('comprobantes', 'Consultar historial y descargar comprobantes de declaraciones presentadas', '/comprobantes'),
  consultar_nomina: operation('nomina', 'Consultar empleados de la empresa', '/nomina/empleados', 'read', empty,
    api('GET', '/api/nomina/empleados', async () => (await import('@/app/api/nomina/empleados/route')).GET, ['data','id','nombre','nombres','apellido','apellidos','cargo','estado','activo'])),
  consultar_roles_nomina: operation('nomina', 'Consultar roles de pago de un período', '/nomina/roles', 'read', periodic,
    api('GET', '/api/nomina/roles', async () => (await import('@/app/api/nomina/roles/route')).GET, ['data','id','periodo','estado','nombre','empleadoNombre','total','neto','total_liquido','nombre_empleado'], compactPeriod)),
  registrar_empleado: operation('nomina', 'Registrar o actualizar un empleado por cédula', '/nomina/empleados', 'write',
    z.strictObject({ cedula: z.string().regex(/^\d{10}$/), nombres: label, apellidos: label, sueldoBase: amount, cargo: label.optional(), fechaIngreso: date.optional() }),
    api('POST', '/api/nomina/empleados', async () => (await import('@/app/api/nomina/empleados/route')).POST, ['data','id','nombres','apellidos','cargo'])),
  generar_roles_nomina: operation('nomina', 'Generar roles de pago de todos los empleados activos del período', '/nomina/roles', 'write', periodic,
    api('POST', '/api/nomina/roles', async () => (await import('@/app/api/nomina/roles/route')).POST, ['data','procesados','errores','empleados','periodo'], compactPeriod)),
  gestionar_nomina: guide('nomina', 'Registrar empleados, generar roles y gestionar la nómina', '/nomina/roles'),
  generar_formulario_107: guide('nomina', 'Preparar y descargar el Formulario 107', '/nomina/formulario-107'),
  revisar_auditoria: guide('auditoria-ia', 'Revisar hallazgos y alertas de auditoría IA', '/auditoria'),
  ejecutar_auditoria: operation('auditoria-ia', 'Ejecutar y guardar la auditoría de comprobantes del período', '/auditoria', 'write', range, { issuer: true }),
  leer_notificaciones: operation('notificaciones', 'Consultar notificaciones de la empresa', '/notificaciones', 'read', empty,
    api('GET', '/api/notificaciones', async () => (await import('@/app/api/notificaciones/route')).GET, ['data','notifications','unreadCount','id','title','message','unread','createdAt','type'])),
  marcar_notificaciones: operation('notificaciones', 'Marcar notificaciones como leídas', '/notificaciones', 'write',
    z.strictObject({ ids: z.array(code).min(1).max(30) }),
    api('PATCH', '/api/notificaciones', async () => (await import('@/app/api/notificaciones/route')).PATCH, ['updated'])),
  gestionar_equipo: guide('admin', 'Gestionar usuarios de la empresa', '/administracion/usuarios'),
  gestionar_roles_equipo: guide('admin.roles', 'Gestionar roles y permisos del equipo', '/administracion/roles'),
  configurar_empresa: guide('configuracion', 'Vincular RUC, cargar firma P12 o configurar IA e integraciones', '/configuracion'),
  gestionar_suscripcion: guide('configuracion', 'Consultar la suscripción y continuar un pago o renovación', '/suscripcion'),
  abrir_panel: guide('dashboard', 'Abrir el panel de indicadores de la empresa', '/panel'),
};

const accountActions = new Set(['consultar_cuentas', 'consultar_vencimientos', 'registrar_pago', 'crear_cuenta', 'actualizar_cuenta']);

export function actionModule(name: string, action: Action, args: Args): ModuleCode {
  return accountActions.has(name) && args.tipoCuenta === 'PAGAR' ? 'cuentas-por-pagar' : action.module;
}

export function availableAssistantActions(access: AssistantAccess) {
  return Object.entries(assistantActions).filter(([name, action]) =>
    (action.requires ?? []).every((code) => access.modules.has(code))
    && (access.modules.has(action.module) || (accountActions.has(name) && access.modules.has('cuentas-por-pagar'))),
  );
}

export function assistantToolDefinitions(access: AssistantAccess) {
  return availableAssistantActions(access).map(([name, action]) => {
    const parameters = z.toJSONSchema(action.schema, { io: 'input' });
    delete parameters.$schema;
    if (accountActions.has(name)) {
      const tipo = (parameters.properties as Record<string, { enum?: string[] }> | undefined)?.tipoCuenta;
      if (tipo) tipo.enum = [
        ...(access.modules.has('cuentas-por-cobrar') ? ['COBRAR'] : []),
        ...(access.modules.has('cuentas-por-pagar') ? ['PAGAR'] : []),
      ];
    }
    return { name, description: `${action.label}. ${action.kind === 'guide' ? 'Abre el flujo en el módulo.' : 'Usa los datos del usuario, sin inventarlos.'}`, parameters };
  });
}
