export type ResultCell = string | number | boolean | null;
export type AssistantResult = {
  title: string;
  status: 'result' | 'completed' | 'queued' | 'handoff' | 'empty' | 'attention';
  metrics?: { label: string; value: string }[];
  table?: { headers: string[]; rows: string[][]; total?: number; truncated?: boolean; rowActions?: (AssistantResultAction | null)[] };
  chart?: { label: string; value: number; display: string }[];
  notes?: { label: string; items: string[] }[];
  links?: { label: string; href: string }[];
  actions?: AssistantResultAction[];
};
export type AssistantResultAction = { name: string; label: string; args: Record<string, ResultCell> };

export type AssistantNotice = { id: string; text: string; href: string; label: string };
export type AssistantHome = {
  date: string;
  incomplete: boolean;
  figures: { label: string; value: string; href: string }[];
  notices: AssistantNotice[];
};

export type ActionInput = {
  type?: string;
  format?: string;
  description?: string;
  enum?: string[];
  properties?: Record<string, ActionInput>;
  required?: string[];
  items?: ActionInput;
  minItems?: number;
  maxItems?: number;
};

export type AssistantCapability = {
  name: string;
  label: string;
  module: string;
  kind: 'read' | 'write' | 'guide';
  href: string;
  schema: ActionInput;
  preset?: Record<string, ResultCell>;
};

const labels: Record<string, string> = {
  id: 'Referencia', ruc: 'RUC', iva: 'IVA', query: 'Búsqueda', jobId: 'Trabajo SRI',
  receptorRazonSocial: 'Receptor', receptor_razon_social: 'Receptor', importe_total: 'Importe', importeTotal: 'Importe',
  razonSocial: 'Razón social', nombre: 'Nombre', apellidos: 'Apellidos', tipoCuenta: 'Tipo de cuenta',
  fecha_vencimiento: 'Vencimiento', fechaVencimiento: 'Vencimiento', precio_unitario: 'Precio unitario',
  iva_porcentaje: 'IVA (%)', ivaAPagar: 'IVA a pagar', irAPagar: 'IR a pagar', saldo_pendiente: 'Saldo pendiente',
  stock_antes: 'Stock anterior', stock_despues: 'Stock final', tipoComprobante: 'Tipo de comprobante',
  unreadCount: 'Sin leer', updated: 'Actualizadas', label: 'Tramo', total: 'Total', totalLiquido: 'Total líquido',
  message: 'Detalle', currency: 'Moneda', clave_acceso: 'Clave de acceso', compras: 'Compras deducibles', ventas: 'Ventas',
  fecha_desde: 'Desde', fecha_hasta: 'Hasta', updated_at: 'Última actualización', saludTributariaPct: 'Salud tributaria (%)',
  variacion: 'Variación', participacion: '% de tus ventas', cliente_nombre: 'Cliente', proveedor_nombre: 'Proveedor', numero_documento: 'Documento', fecha_emision: 'Emisión', fechaEmision: 'Emisión', identificacion: 'Identificación', ventasSinImpuestos: 'Ventas sin impuestos', ventasConCosto: 'Ventas con costo', costoVendido: 'Costo', gananciaBruta: 'Ganancia bruta', gananciaNeta: 'Ganancia neta', gastosDelMes: 'Gastos sin IVA', gastosSinIva: 'Sin IVA', ivaDeGastos: 'IVA', totalGastado: 'Total gastado', registrados: 'Gastos registrados', ventasEfectivo: 'Ventas en efectivo', efectivoEsperado: 'Debería haber', validaHasta: 'Válida hasta', numero: 'Número', comparadoCon: 'Comparado con', anio: 'Año', periodo: 'Período', fechaDesde: 'Desde', fechaHasta: 'Hasta', posItems: 'Productos', items: 'Artículos',
};

export function resultLabel(key: string) {
  if (Object.hasOwn(labels, key)) return labels[key];
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function moduleLink(href: string) {
  return /^\/(?!\/|api\/)[a-z0-9/-]+$/i.test(href);
}

export function downloadLink(href: string) {
  return /^\/api\/(?:sri\/(?:comprobantes\/\d{49}\/(?:xml|pdf)|guia-remision\/[\w-]+\/ride)|declaraciones\/ats\/[\w-]+\/xml|cotizaciones\/[\w-]+\/pdf)$/.test(href);
}
