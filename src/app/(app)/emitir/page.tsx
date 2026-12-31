"use client";

import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, Plus, X } from "lucide-react";
import Topbar from "@/components/layout/Topbar";
import { sriClient } from "@/lib/sriClient";
import { apiFetch } from "@/lib/apiFetch";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import FacturaEmitirForm from "@/components/emitir/FacturaEmitirForm";
import type { ProductoInventario as ProductoCatalogo } from "@/components/comprobantes/types";
import type { CotizacionDetalle } from "@/services/sri-api/cotizaciones";
import PuntoEmisionSelect from "@/components/comprobantes/PuntoEmisionSelect";
import { COD_IVA, FORMA_PAGO, LINEA_VACIA, buildFacturaDatos, calcTotal, conFilaSiguiente, detallesAdicionalesDe, lineaEnBlanco, type DetalleItem } from "@/components/emitir/factura-calculos";

const TIPOS: ({ cod: string; label: string; desc: string; icon: React.ReactNode })[] = [
  { cod: '01', label: 'Factura', desc: 'Comprobante de venta',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg> },
  { cod: '03', label: 'Liquidación de Compra', desc: 'Adquisición a personas no obligadas',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></svg> },
  { cod: '04', label: 'Nota de Crédito', desc: 'Anulación o descuento',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5" /><path d="M18 2l4 4-9 9-4-1 1-4 9-9z" /></svg> },
  { cod: '05', label: 'Nota de Débito', desc: 'Incremento del valor',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" /></svg> },
  { cod: '06', label: 'Guía de Remisión', desc: 'Transporte de mercadería',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M22 12h-4l-3 9H9l-3-9H2" /><path d="M9 3l3 9 3-9" /></svg> },
  { cod: '07', label: 'Comprobante de Retención', desc: 'Retención en la fuente',
    icon: <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" /></svg> },
];

const selectCampo = "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-60";
const tituloSeccion = "text-base font-semibold text-brand-gray-900";

const TIPOS_ID = [
  { value: '04', label: 'RUC' },
  { value: '05', label: 'Cédula' },
  { value: '06', label: 'Pasaporte' },
  { value: '07', label: 'Consumidor Final' },
  { value: '08', label: 'Identificación del Exterior' },
];

const COD_RETENCION = [
  { codigo: '1', label: 'Renta', retenciones: [
    { codigoRetencion: '303', label: 'Honorarios', porcentaje: 10 },
    { codigoRetencion: '304', label: 'Servicios profesionales', porcentaje: 10 },
    { codigoRetencion: '307', label: 'Arrendamiento bienes inmuebles', porcentaje: 8 },
    { codigoRetencion: '308', label: 'Arrendamiento bienes muebles', porcentaje: 8 },
    { codigoRetencion: '309', label: 'Seguros y reaseguros', porcentaje: 8 },
    { codigoRetencion: '310', label: 'Intereses', porcentaje: 10 },
    { codigoRetencion: '311', label: 'Comisiones', porcentaje: 10 },
    { codigoRetencion: '332', label: 'Compra de bienes', porcentaje: 2 },
    { codigoRetencion: '312', label: 'Servicios predomina intelectual', porcentaje: 10 },
    { codigoRetencion: '319', label: 'Publicidad y comunicación', porcentaje: 6 },
    { codigoRetencion: '320', label: 'Transporte privado', porcentaje: 2 },
    { codigoRetencion: '321', label: 'Transporte público', porcentaje: 2 },
    { codigoRetencion: '322', label: 'Alimentación', porcentaje: 2 },
    { codigoRetencion: '323', label: 'Otros servicios', porcentaje: 2 },
  ]},
  { codigo: '2', label: 'IVA', retenciones: [
    { codigoRetencion: '1', label: 'Retención IVA 30%', porcentaje: 30 },
    { codigoRetencion: '2', label: 'Retención IVA 70%', porcentaje: 70 },
    { codigoRetencion: '3', label: 'Retención IVA 100%', porcentaje: 100 },
    { codigoRetencion: '4', label: 'Retención IVA 20%', porcentaje: 20 },
    { codigoRetencion: '5', label: 'Retención IVA 50%', porcentaje: 50 },
    { codigoRetencion: '6', label: 'Retención IVA 10%', porcentaje: 10 },
  ]},
];

const COD_MOTIVO_NC = [
  { value: '1', label: 'Anulación total' },
  { value: '2', label: 'Anulación parcial' },
  { value: '3', label: 'Descuento total' },
  { value: '4', label: 'Descuento parcial' },
  { value: '5', label: 'Reintegro de gastos' },
  { value: '6', label: 'Otros' },
];

const COD_MOTIVO_ND = [
  { value: '1', label: 'Intereses por mora' },
  { value: '2', label: 'Aumento en valor' },
  { value: '3', label: 'Penalidades' },
  { value: '4', label: 'Otros' },
];

interface Destinatario { identificacion: string; razonSocial: string; dirDestino: string; motivoTraslado: string; codDocSustento: string; numDocSustento: string; detalles: DetalleItem[]; }
interface ProductoInventario { id: string; codigo: string; nombre: string; precio_unitario: string; iva_porcentaje: number; stock: string; activo: boolean; }
interface ContactoResumen { id: string; tipoIdentificacion: string; identificacion: string; razonSocial: string; email?: string | null; telefono?: string | null; direccion?: string | null; }

function ivaCodeFromPorcentaje(porcentaje: number): string {
  if (porcentaje === 5) return '3';
  if (porcentaje === 15) return '2';
  return '0';
}

const L = (v: any) => v ?? 0;

export default function EmitirPage() {
  return (
    <Suspense
      fallback={
        <>
          <Topbar title="Emitir" />
          <main className="ui-page flex-1 flex items-center justify-center text-sm text-brand-gray-500">
            Cargando…
          </main>
        </>
      }
    >
      <EmitirPageContent />
    </Suspense>
  );
}

function EmitirPageContent() {
  const { hasSriLinked } = useAuth();
  const searchParams = useSearchParams();
  const [selectedTipo, setSelectedTipo] = useState<any>(null);
  const [emitiendo, setEmitiendo] = useState(false);
  const [resultado, setResultado] = useState<any>(null);

  useEffect(() => {
    const tipo = searchParams.get("tipo");
    if (!tipo || selectedTipo) return;
    const match = TIPOS.find((t) => t.cod === tipo);
    if (match) setSelectedTipo(match);
  }, [searchParams, selectedTipo]);

  // Emisores vinculados
  const [emisores, setEmisores] = useState<any[]>([]);
  const [loadingEmisores, setLoadingEmisores] = useState(true);

  // Inventario
  const [productos, setProductos] = useState<ProductoInventario[]>([]);

  // Contactos (clientes o proveedores según el tipo de comprobante)
  const [contactos, setContactos] = useState<ContactoResumen[]>([]);

  // Common fields
  const [ambiente, setAmbiente] = useState('2');
  const [fechaEmision, setFechaEmision] = useState(new Date().toISOString().split('T')[0]);
  const [emisorRuc, setEmisorRuc] = useState('');
  const [secuencial, setSecuencial] = useState('');
  const [serieEmision, setSerieEmision] = useState('');
  const [tipoId, setTipoId] = useState('04');
  const [identificacion, setIdentificacion] = useState('');
  const [razonSocial, setRazonSocial] = useState('');
  const [direccion, setDireccion] = useState('');
  const [email, setEmail] = useState('');
  const [detalles, setDetalles] = useState<DetalleItem[]>([{ ...LINEA_VACIA }]);

  // Factura-specific
  const [propina, setPropina] = useState(0);
  const [formaPago, setFormaPago] = useState('01');
  const [plazo, setPlazo] = useState(0);
  const [guardarCliente, setGuardarCliente] = useState(true);
  const [observaciones, setObservaciones] = useState('');

  // NC/ND-specific
  const [docModTipo, setDocModTipo] = useState('01');
  const [docModNumero, setDocModNumero] = useState('');
  const [docModFecha, setDocModFecha] = useState('');
  const [motivo, setMotivo] = useState('');
  const [codMotivoNC, setCodMotivoNC] = useState('1');
  const [motivosND, setMotivosND] = useState<{ razon: string; valor: number }[]>([{ razon: '', valor: 0 }]);

  // Retención-specific
  const [periodoFiscal, setPeriodoFiscal] = useState(() => {
    const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [retenciones, setRetenciones] = useState<any[]>([{ codigo: '1', codigoRetencion: '332', baseImponible: 0, porcentajeRetener: 2, valorRetenido: 0, codDocSustento: '01', numDocSustento: '', fechaEmisionDocSustento: '' }]);

  // Guía-specific
  const [transportista, setTransportista] = useState({ razonSocial: '', tipoIdentificacion: '04', identificacion: '', placa: '' });
  const [fechaIniTransporte, setFechaIniTransporte] = useState('');
  const [fechaFinTransporte, setFechaFinTransporte] = useState('');
  const [destinatarios, setDestinatarios] = useState<Destinatario[]>([{ identificacion: '', razonSocial: '', dirDestino: '', motivoTraslado: '', codDocSustento: '01', numDocSustento: '', detalles: [] }]);

  function handleRetencionChange(i: number, field: string, value: any) {
    const r = [...retenciones];
    (r[i] as any)[field] = value;
    if (field === 'baseImponible' || field === 'codigoRetencion') {
      const tipo = COD_RETENCION.find(t => t.codigo === r[i].codigo);
      const ret = tipo?.retenciones.find(x => x.codigoRetencion === r[i].codigoRetencion);
      if (ret) {
        r[i].porcentajeRetener = ret.porcentaje;
        r[i].valorRetenido = Number(((r[i].baseImponible || 0) * ret.porcentaje / 100).toFixed(2));
      }
    }
    setRetenciones(r);
  }

  function agregarRetencion() { setRetenciones([...retenciones, { codigo: '1', codigoRetencion: '332', baseImponible: 0, porcentajeRetener: 2, valorRetenido: 0, codDocSustento: '01', numDocSustento: '', fechaEmisionDocSustento: '' }]); }
  function eliminarRetencion(i: number) { if (retenciones.length > 1) setRetenciones(retenciones.filter((_, idx) => idx !== i)); }
  // Factura desde una cotización: se cargan sus datos y el usuario la emite.
  const [cotizacionId, setCotizacionId] = useState('');
  const cotizacionPedida = searchParams.get('cotizacion');
  useEffect(() => {
    if (!cotizacionPedida) return;
    let vigente = true;
    apiFetch(`/api/cotizaciones/${encodeURIComponent(cotizacionPedida)}`)
      .then(async (res) => {
        const cuerpo = await res.json().catch(() => null) as { data?: CotizacionDetalle; message?: string } | null;
        if (!res.ok || !cuerpo?.data) throw new Error(cuerpo?.message || 'No se pudo cargar la cotización');
        if (!vigente) return;
        const c = cuerpo.data;
        if (c.estado === 'FACTURADA') throw new Error(`La cotización ${c.numero} ya se facturó.`);
        setCotizacionId(c.id);
        if (c.tipoIdentificacion) setTipoId(c.tipoIdentificacion);
        setIdentificacion(c.identificacion ?? '');
        setRazonSocial(c.cliente);
        setDireccion(c.direccion ?? '');
        setEmail(c.email ?? '');
        setDetalles(conFilaSiguiente(c.lineas));
        setObservaciones(`Cotización N.º ${c.numero}`);
      })
      .catch((err: unknown) => { if (vigente) toast.error(err instanceof Error ? err.message : 'No se pudo cargar la cotización'); });
    return () => { vigente = false; };
  }, [cotizacionPedida]);

  function agregarDetalle() { setDetalles([...detalles, { ...LINEA_VACIA }]); }
  function eliminarDetalle(i: number) { if (detalles.length > 1) setDetalles(detalles.filter((_, idx) => idx !== i)); }

  function agregarDestinatario() { setDestinatarios([...destinatarios, { identificacion: '', razonSocial: '', dirDestino: '', motivoTraslado: '', codDocSustento: '01', numDocSustento: '', detalles: [] }]); }
  function agregarMotivoND() { setMotivosND([...motivosND, { razon: '', valor: 0 }]); }

  function buildDatos(): any {
    const totales = calcTotal(detalles);
    const base = {
      fechaEmision,
      secuencial: secuencial || undefined,
      tipoIdentificacionComprador: tipoId,
      identificacionComprador: identificacion,
      razonSocialComprador: razonSocial,
      direccionComprador: direccion || undefined,
    };
    const impuestoMap = new Map<string, any>();
    for (const d of detalles) {
      const key = d.iva;
      const baseI = d.cantidad * d.precioUnitario - d.descuento;
      const iva = COD_IVA.find(i => i.value === d.iva);
      if (!impuestoMap.has(key)) impuestoMap.set(key, { codigo: '2', codigoPorcentaje: key, baseImponible: 0, tarifa: iva?.tarifa || 0, valor: 0 });
      const e = impuestoMap.get(key)!;
      e.baseImponible += baseI;
      e.valor += baseI * (iva?.tarifa || 0) / 100;
    }
    const totalConImpuestos = Array.from(impuestoMap.values()).map((e: any) => ({ ...e, baseImponible: Number(e.baseImponible.toFixed(2)), valor: Number(e.valor.toFixed(2)) }));

    if (selectedTipo.cod === '01') {
      return buildFacturaDatos({
        fechaEmision,
        secuencial,
        tipoId,
        identificacion,
        razonSocial,
        direccion,
        email,
        detalles,
        propina,
        formaPago,
        plazo,
        observaciones,
      });
    }

    if (selectedTipo.cod === '04') {
      return {
        ...base,
        totalSinImpuestos: totales.sinImp,
        totalConImpuestos,
        importeTotal: totales.total,
        valorModificacion: totales.total,
        motivo,
        codDocModificado: docModTipo,
        numDocModificado: docModNumero,
        fechaEmisionDocSustento: docModFecha,
        detalles: detalles.map(d => {
          const adicionales = detallesAdicionalesDe(d);
          return {
            codigoPrincipal: d.codigoPrincipal, descripcion: d.descripcion, cantidad: d.cantidad, precioUnitario: d.precioUnitario, descuento: d.descuento,
            precioTotalSinImpuesto: d.cantidad * d.precioUnitario - d.descuento,
            impuestos: [{ codigo: '2', codigoPorcentaje: d.iva, tarifa: COD_IVA.find(i => i.value === d.iva)?.tarifa || 0, baseImponible: d.cantidad * d.precioUnitario - d.descuento, valor: ((d.cantidad * d.precioUnitario - d.descuento) * (COD_IVA.find(i => i.value === d.iva)?.tarifa || 0) / 100) }],
            ...(adicionales ? { detallesAdicionales: adicionales } : {}),
          };
        }),
      };
    }

    if (selectedTipo.cod === '05') {
      return {
        ...base,
        totalSinImpuestos: totales.sinImp,
        importeTotal: totales.total,
        valorTotal: totales.total,
        codDocModificado: docModTipo,
        numDocModificado: docModNumero,
        fechaEmisionDocSustento: docModFecha,
        motivos: motivosND.filter(m => m.razon && m.valor > 0),
        totalConImpuestos,
        impuestos: Array.from(impuestoMap.values()).map((e: any) => ({ ...e, baseImponible: Number(e.baseImponible.toFixed(2)), valor: Number(e.valor.toFixed(2)) })),
      };
    }

    if (selectedTipo.cod === '07') {
      return {
        ...base,
        periodoFiscal,
        impuestos: retenciones.map(r => ({
          codigo: r.codigo, codigoRetencion: r.codigoRetencion,
          baseImponible: r.baseImponible, porcentajeRetener: r.porcentajeRetener, valorRetenido: r.valorRetenido,
          codDocSustento: r.codDocSustento, numDocSustento: r.numDocSustento, fechaEmisionDocSustento: r.fechaEmisionDocSustento,
          totalSinImpuestos: r.baseImponible, importeTotal: r.baseImponible,
        })),
        infoCompRetencion: {
          fechaEmision,
          obligadoContabilidad: 'SI',
          tipoIdentificacionSujetoRetenido: tipoId,
          razonSocialSujetoRetenido: razonSocial,
          identificacionSujetoRetenido: identificacion,
          periodoFiscal,
        },
      };
    }

    if (selectedTipo.cod === '06') {
      return {
        ...base,
        infoGuiaRemision: {
          fechaEmision,
          dirPartida: direccion || '',
          razonSocialTransportista: transportista.razonSocial,
          tipoIdentificacionTransportista: transportista.tipoIdentificacion,
          rucTransportista: transportista.identificacion,
          obligadoContabilidad: 'SI',
          fechaIniTransporte: fechaIniTransporte || fechaEmision,
          fechaFinTransporte: fechaFinTransporte || fechaEmision,
          placa: transportista.placa,
        },
        destinatarios: destinatarios.filter(d => d.identificacion).map(d => ({
          identificacionDestinatario: d.identificacion,
          razonSocialDestinatario: d.razonSocial,
          dirDestinatario: d.dirDestino || undefined,
          motivoTraslado: d.motivoTraslado,
          codDocSustento: d.codDocSustento,
          numDocSustento: d.numDocSustento,
          numAutDocSustento: '',
          fechaEmisionDocSustento: fechaEmision,
          detalles: d.detalles.map((dd: DetalleItem) => ({
            codigoInterno: dd.codigoPrincipal, descripcion: dd.descripcion, cantidad: dd.cantidad,
          })),
        })),
      };
    }

    if (selectedTipo.cod === '03') {
      return {
        ...base,
        tipoIdentificacionProveedor: tipoId,
        identificacionProveedor: identificacion,
        razonSocialProveedor: razonSocial,
        totalSinImpuestos: totales.sinImp,
        totalDescuento: totales.desc,
        importeTotal: totales.total,
        totalConImpuestos,
        pagos: [{ formaPago: formaPago, total: totales.total, ...(plazo > 0 ? { plazo, unidadTiempo: 'dias' } : {}) }],
        detalles: detalles.map(d => {
          const adicionales = detallesAdicionalesDe(d);
          return {
            codigoPrincipal: d.codigoPrincipal, descripcion: d.descripcion, cantidad: d.cantidad, precioUnitario: d.precioUnitario, descuento: d.descuento,
            precioTotalSinImpuesto: d.cantidad * d.precioUnitario - d.descuento,
            impuestos: [{ codigo: '2', codigoPorcentaje: d.iva, tarifa: COD_IVA.find(i => i.value === d.iva)?.tarifa || 0, baseImponible: d.cantidad * d.precioUnitario - d.descuento, valor: ((d.cantidad * d.precioUnitario - d.descuento) * (COD_IVA.find(i => i.value === d.iva)?.tarifa || 0) / 100) }],
            ...(adicionales ? { detallesAdicionales: adicionales } : {}),
          };
        }),
      };
    }
  }

  useEffect(() => {
    if (!hasSriLinked) return;
    sriClient.getEmisores().then((res: any) => {
      const list = res.emisores || [];
      setEmisores(list);
      if (list.length === 1) {
        setEmisorRuc(list[0].ruc);
        setAmbiente(list[0].ambiente || '2');
      }
    }).catch(() => {}).finally(() => setLoadingEmisores(false));
    apiFetch('/api/ecommerce/productos?activo=true')
      .then(res => res.json())
      .then(data => { if (Array.isArray(data.data)) setProductos(data.data); })
      .catch(() => {});
  }, [hasSriLinked]);

  function seleccionarProducto(i: number, codigo: string) {
    const n = [...detalles];
    const p = productos.find(pr => pr.codigo === codigo);
    if (p) {
      n[i] = { ...n[i], codigoPrincipal: p.codigo, descripcion: p.nombre, precioUnitario: parseFloat(p.precio_unitario) || 0, iva: ivaCodeFromPorcentaje(p.iva_porcentaje) };
    } else {
      n[i] = { ...n[i], codigoPrincipal: '', descripcion: '', precioUnitario: 0, iva: '2' };
    }
    setDetalles(n);
  }

  function registrarProductoEnLinea(producto: ProductoCatalogo, indice: number) {
    setProductos((prev) => [
      { ...producto, activo: true },
      ...prev.filter((item) => item.id !== producto.id),
    ]);
    setDetalles((prev) => conFilaSiguiente(prev.map((linea, i) => (
      i === indice
        ? {
            ...linea,
            codigoPrincipal: producto.codigo,
            descripcion: producto.nombre,
            precioUnitario: parseFloat(producto.precio_unitario) || 0,
            iva: ivaCodeFromPorcentaje(producto.iva_porcentaje),
          }
        : linea
    ))));
  }

  function agregarProductoInventario(codigo: string) {
    const p = productos.find((pr) => pr.codigo === codigo);
    if (!p) return;
    const linea: DetalleItem = {
      ...LINEA_VACIA,
      codigoPrincipal: p.codigo,
      descripcion: p.nombre,
      precioUnitario: parseFloat(p.precio_unitario) || 0,
      iva: ivaCodeFromPorcentaje(p.iva_porcentaje),
    };
    setDetalles((prev) => {
      const existente = prev.findIndex((l) => l.codigoPrincipal === p.codigo);
      if (existente >= 0) {
        return conFilaSiguiente(prev.map((l, i) => (i === existente ? { ...l, cantidad: l.cantidad + 1 } : l)));
      }
      const vacia = prev.findIndex((l) => lineaEnBlanco(l));
      if (vacia >= 0) {
        return conFilaSiguiente(prev.map((l, i) => (i === vacia ? { ...l, ...linea } : l)));
      }
      return conFilaSiguiente([...prev, linea]);
    });
  }

  const receptorEsProveedor = selectedTipo ? ['03', '07'].includes(selectedTipo.cod) : false;
  const tipoContacto = receptorEsProveedor ? 'proveedor' : 'cliente';

  useEffect(() => {
    if (!selectedTipo || !hasSriLinked) return;
    let cancel = false;
    apiFetch(`/api/contactos?tipo=${receptorEsProveedor ? 'proveedor' : 'cliente'}&activo=true`)
      .then(res => res.json())
      .then(data => { if (!cancel && Array.isArray(data.data)) setContactos(data.data); })
      .catch(() => {});
    return () => { cancel = true; };
  }, [selectedTipo, hasSriLinked, receptorEsProveedor]);

  function aplicarContacto(c: ContactoResumen) {
    setTipoId(c.tipoIdentificacion);
    setIdentificacion(c.identificacion);
    setRazonSocial(c.razonSocial);
    setDireccion(c.direccion || '');
    setEmail(c.email || '');
  }

  function seleccionarContacto(identificacionSel: string) {
    const c = contactos.find(x => x.identificacion === identificacionSel);
    if (c) aplicarContacto(c);
    else setIdentificacion(identificacionSel);
  }

  function registrarContactoEnFactura(contacto: ContactoResumen) {
    setContactos((prev) => [contacto, ...prev.filter((item) => item.id !== contacto.id)]);
    aplicarContacto(contacto);
  }

  async function guardarContactoSiNuevo() {
    if (!identificacion.trim() || !razonSocial.trim() || tipoId === '07') return;
    if (contactos.some(c => c.identificacion === identificacion.trim())) return;
    try {
      const res = await apiFetch('/api/contactos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tipoIdentificacion: tipoId,
          identificacion: identificacion.trim(),
          razonSocial: razonSocial.trim(),
          email: email || undefined,
          direccion: direccion || undefined,
          esCliente: !receptorEsProveedor,
          esProveedor: receptorEsProveedor,
        }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.data) setContactos(prev => [...prev, data.data]);
        toast.success(`${receptorEsProveedor ? 'Proveedor' : 'Cliente'} guardado en contactos`);
      }
    } catch {}
  }

  const handleEmitir = async () => {
    const lineasActivas = detalles.filter((d) => !lineaEnBlanco(d));
    if ((t === '01' || t === '03' || t === '04') && (lineasActivas.length === 0 || lineasActivas.some(d => !d.codigoPrincipal || !d.descripcion))) {
      toast.error('Todos los ítems deben ser productos/servicios registrados en el inventario');
      return;
    }
    setEmitiendo(true);
    setResultado(null);
    try {
      if (!(t === '01' && !guardarCliente)) await guardarContactoSiNuevo();
      const res = await sriClient.emitirGeneral({
        tipo: selectedTipo.cod,
        emisorRuc,
        ambiente,
        serie: serieEmision || undefined,
        cotizacionId: t === '01' && cotizacionId ? cotizacionId : undefined,
        datos: buildDatos(),
      });
      setResultado(res);
      if (res.requierePolling) toast.info(`Enviado al SRI. Clave: ${res.claveAcceso}. El sistema lo consultará automáticamente.`);
      else if (res.estado === 'AUTORIZADO') toast.success(`AUTORIZADO · Nro: ${res.numeroAutorizacion}`);
      else toast.warning(`Estado: ${res.estado}. ${res.error?.mensaje || ''}`);
    } catch (err: any) { toast.error(err.message || 'Error al emitir'); }
    finally { setEmitiendo(false); }
  };

  if (!hasSriLinked) return (<><title>Emitir - EXA ATI</title><Topbar title="Emitir Comprobantes" /><main className="ui-page flex-1 w-full"><EmptyState title="Vincula tu RUC del SRI en Configuración para emitir comprobantes." /></main></>);
  if (!selectedTipo) return (
    <>
      <title>Emitir - EXA ATI</title>
      <Topbar title="Emitir" hideTitle />
      <main className="ui-page flex-1">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-brand-gray-900 md:text-[28px]">Emitir</h1>
          <p className="mt-1 text-sm text-brand-gray-600">Elige el comprobante que vas a enviar al SRI.</p>
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {TIPOS.map((tipo) => (
            <li key={tipo.cod}>
              <button
                type="button"
                onClick={() => setSelectedTipo(tipo)}
                className="flex h-full min-h-20 w-full cursor-pointer items-center gap-3.5 rounded-xl border border-brand-gray-200 bg-card p-4 text-left transition-colors hover:border-brand-gray-400 hover:bg-brand-gray-50 focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-activo text-acento">{tipo.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-brand-gray-900">{tipo.label}</span>
                  <span className="mt-0.5 block text-sm text-brand-gray-600">{tipo.desc}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-brand-gray-500" />
              </button>
            </li>
          ))}
        </ul>
      </main>
    </>
  );

  const t = selectedTipo.cod;
  const totales = t === '01' || t === '03' || t === '04' ? calcTotal(detalles) : null;

  if (t === '01') {
    return (
      <>
        <title>Nueva factura - EXA ATI</title>
        <Topbar title="Nueva factura" />
        <FacturaEmitirForm
          emisores={emisores}
          emisorRuc={emisorRuc}
          fechaEmision={fechaEmision}
          onFechaEmision={setFechaEmision}
          secuencial={secuencial}
          onSecuencial={setSecuencial}
          serieEmision={serieEmision}
          onSerieEmision={setSerieEmision}
          ambiente={ambiente}
          onAmbiente={setAmbiente}
          contactos={contactos}
          onSeleccionarContacto={seleccionarContacto}
          onContactoCreado={registrarContactoEnFactura}
          tipoId={tipoId}
          onTipoId={setTipoId}
          identificacion={identificacion}
          onIdentificacion={setIdentificacion}
          razonSocial={razonSocial}
          onRazonSocial={setRazonSocial}
          email={email}
          onEmail={setEmail}
          guardarCliente={guardarCliente}
          onGuardarCliente={setGuardarCliente}
          productos={productos}
          detalles={detalles}
          onDetalles={setDetalles}
          onAgregarProducto={agregarProductoInventario}
          onProductoCreado={registrarProductoEnLinea}
          onAgregarLinea={agregarDetalle}
          onEliminarLinea={eliminarDetalle}
          formaPago={formaPago}
          onFormaPago={setFormaPago}
          plazo={plazo}
          onPlazo={setPlazo}
          propina={propina}
          onPropina={setPropina}
          observaciones={observaciones}
          onObservaciones={setObservaciones}
          emitiendo={emitiendo}
          resultado={resultado}
          onEmitir={handleEmitir}
          onOtra={() => {
            setResultado(null);
            setCotizacionId('');
            setTipoId('04');
            setIdentificacion('');
            setRazonSocial('');
            setDireccion('');
            setEmail('');
            setSecuencial('');
            setDetalles([{ ...LINEA_VACIA }]);
            setPropina(0);
            setFormaPago('01');
            setPlazo(0);
            setGuardarCliente(true);
            setObservaciones('');
          }}
          onCambiarTipo={() => { setSelectedTipo(null); setResultado(null); }}
        />
      </>
    );
  }

  return (
    <>
      <title>Emitir {selectedTipo.label} - EXA ATI</title>
      <Topbar title={`Emitir ${selectedTipo.label}`} />
      <main className="ui-page flex-1">
        <Button variant="outline" size="sm" className="self-start" onClick={() => { setSelectedTipo(null); setResultado(null); }}><ArrowLeft aria-hidden className="size-4" /> Cambiar tipo</Button>
        <Card className="flex flex-col gap-6 p-4 md:p-5">

          {/* === COMMON SECTION === */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="flex flex-col gap-1.5"><Label>RUC Emisor *</Label>
              {loadingEmisores ? (
                <Input value="Cargando..." disabled className="text-brand-gray-500" />
              ) : (
                <select value={emisorRuc} onChange={e => {
                  const sel = emisores.find(em => em.ruc === e.target.value);
                  setEmisorRuc(e.target.value);
                  if (sel?.ambiente) setAmbiente(sel.ambiente);
                }} className={selectCampo}>
                  <option value="">Seleccionar RUC...</option>
                  {emisores.map(em => (
                    <option key={em.ruc} value={em.ruc}>
                      {em.ruc} — {em.razonSocial}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-col gap-1.5"><Label>Fecha Emisión *</Label><Input type="date" value={fechaEmision} onChange={e => setFechaEmision(e.target.value)} /></div>
            <div className="flex flex-col gap-1.5"><Label>Número de esta emisión (opcional)</Label><Input value={secuencial} onChange={e => setSecuencial(e.target.value.replace(/\D/g, "").slice(0, 9))} placeholder="Vacío = el siguiente de la serie" /></div>
            <div className="flex flex-col gap-1.5"><Label>Moneda</Label><Input value="USD" disabled className="text-brand-gray-500" /></div>
          </div>

          <PuntoEmisionSelect
            ruc={emisorRuc}
            tipo={t}
            serie={serieEmision}
            onSerieChange={setSerieEmision}
            onSerieInfo={(info) => { if (info) setAmbiente(info.ambiente); }}
            refresco={resultado?.claveAcceso}
          />

          {/* === AMBIENTE === */}
          <div className="flex items-center gap-4 p-3 bg-brand-gray-50 rounded-lg border">
            <span className={tituloSeccion}>Ambiente</span>
            <span className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-md border font-semibold ${ambiente === '2' ? 'bg-success-pale border-success-light text-success' : 'bg-aviso-pale border-brand-amber/40 text-aviso'}`}>
              {ambiente === '2' ? 'Producción' : 'Pruebas'}
            </span>
            <span className="text-xs text-brand-gray-500">Configurado en el establecimiento elegido (Autorizaciones).</span>
          </div>

          {/* === RECEPTOR / PROVEEDOR / SUJETO RETENIDO === */}
          <div>
            <div className="flex flex-col gap-1.5">
              <Label>{tipoContacto === 'proveedor' ? 'Proveedor registrado' : 'Cliente registrado'}</Label>
              <select value={contactos.some(c => c.identificacion === identificacion) ? identificacion : ''} onChange={e => seleccionarContacto(e.target.value)} className={selectCampo}>
                <option value="">— Nuevo: ingresar datos manualmente —</option>
                {contactos.map(c => (
                  <option key={c.id} value={c.identificacion}>
                    {c.identificacion} — {c.razonSocial}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mt-3">
            <div className="flex flex-col gap-1.5"><Label>Tipo ID</Label>
              <select value={tipoId} onChange={e => setTipoId(e.target.value)} className={selectCampo}>{TIPOS_ID.map(ti => <option key={ti.value} value={ti.value}>{ti.label}</option>)}</select>
            </div>
            <div className="flex flex-col gap-1.5"><Label>Identificación *</Label><Input value={identificacion} onChange={e => setIdentificacion(e.target.value)} placeholder="Número" /></div>
            <div className="flex flex-col gap-1.5 col-span-2"><Label>Razón Social *</Label><Input value={razonSocial} onChange={e => setRazonSocial(e.target.value)} placeholder="Nombre" /></div>
            <div className="flex flex-col gap-1.5"><Label>Email</Label><Input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="correo@ejemplo.com" /></div>
            </div>
          </div>

          {/* === FACTURA / LC / NC: DETALLES === */}
          {(t === '01' || t === '03' || t === '04') && (
            <div>
              <div className="flex items-center justify-between mb-3"><h2 className={tituloSeccion}>Detalles</h2><Button type="button" variant="outline" size="sm" onClick={agregarDetalle}><Plus aria-hidden className="size-4" /> Agregar</Button></div>
              {detalles.map((d, i) => {
                const sel = productos.find(p => p.codigo === d.codigoPrincipal);
                return (
                <div key={i} className="border border-brand-gray-200 rounded-lg p-3 grid grid-cols-2 md:grid-cols-8 gap-2 mb-2">
                  <div className="col-span-4"><Label className="mb-1.5">Producto / Servicio (inventario)</Label>
                    <select value={d.codigoPrincipal} onChange={e => seleccionarProducto(i, e.target.value)} className={selectCampo}>
                      <option value="">Seleccionar del inventario...</option>
                      {productos.map(p => (
                        <option key={p.id} value={p.codigo}>
                          {p.codigo} — {p.nombre} (stock: {parseFloat(p.stock).toFixed(0)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div><Label className="mb-1.5">Cant.</Label><Input type="number" size={1} value={d.cantidad} onChange={e => { const n = [...detalles]; n[i].cantidad = parseFloat(e.target.value) || 0; setDetalles(n); }} /></div>
                  <div><Label className="mb-1.5">P. Unit.</Label><Input type="number" size={1} value={d.precioUnitario} disabled={!!sel} title={sel ? 'Precio definido en inventario' : ''} onChange={e => { const n = [...detalles]; n[i].precioUnitario = parseFloat(e.target.value) || 0; setDetalles(n); }} /></div>
                  <div><Label className="mb-1.5">Desc.</Label><Input type="number" size={1} value={d.descuento} onChange={e => { const n = [...detalles]; n[i].descuento = parseFloat(e.target.value) || 0; setDetalles(n); }} /></div>
                  <div><Label className="mb-1.5">IVA</Label>
                    <select value={d.iva} disabled={!!sel} title={sel ? 'IVA definido en inventario' : ''} onChange={e => { const n = [...detalles]; n[i].iva = e.target.value; setDetalles(n); }} className={selectCampo}>{COD_IVA.map(iv => <option key={iv.value} value={iv.value}>{iv.label}</option>)}</select>
                  </div>
                  <div className="flex items-end"><Button type="button" variant="ghost" size="icon" aria-label="Quitar" title="Quitar" onClick={() => eliminarDetalle(i)} disabled={detalles.length <= 1}><X aria-hidden className="size-4" /></Button></div>
                </div>
                );
              })}
              {totales && (
                <div className="bg-brand-gray-50 rounded-lg p-3 flex gap-6 text-xs font-mono mt-2">
                  <span>Sin Imp: <strong>${totales.sinImp.toFixed(2)}</strong></span>
                  <span>IVA: <strong>${totales.conIVA.toFixed(2)}</strong></span>
                  <span>Total: <strong>${totales.total.toFixed(2)}</strong></span>
                </div>
              )}
            </div>
          )}

          {/* === FACTURA-SPECIFIC: PROPINA + PAGO === */}
          {t === '01' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="flex flex-col gap-1.5"><Label>Propina</Label><Input type="number" value={propina} onChange={e => setPropina(parseFloat(e.target.value) || 0)} /></div>
              <div className="flex flex-col gap-1.5"><Label>Forma de Pago</Label>
                <select value={formaPago} onChange={e => setFormaPago(e.target.value)} className={selectCampo}>{FORMA_PAGO.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}</select>
              </div>
              <div className="flex flex-col gap-1.5"><Label>Plazo (días crédito)</Label><Input type="number" min={0} value={plazo} onChange={e => setPlazo(parseInt(e.target.value) || 0)} placeholder="0 = contado" /></div>
            </div>
          )}

          {/* === NC/ND: DOCUMENTO MODIFICADO === */}
          {(t === '04' || t === '05') && (
            <div>
              <h2 className={`${tituloSeccion} mb-3`}>Documento Modificado</h2>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="flex flex-col gap-1.5"><Label>Tipo</Label>
                  <select value={docModTipo} onChange={e => setDocModTipo(e.target.value)} className={selectCampo}>
                    <option value="01">Factura</option><option value="04">Nota de Crédito</option><option value="05">Nota de Débito</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5"><Label>Número</Label><Input value={docModNumero} onChange={e => setDocModNumero(e.target.value)} placeholder="001-001-000000001" /></div>
                <div className="flex flex-col gap-1.5"><Label>Fecha emisión</Label><Input type="date" value={docModFecha} onChange={e => setDocModFecha(e.target.value)} /></div>
              </div>
              {t === '04' && (
                <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5"><Label>Motivo</Label>
                    <select value={codMotivoNC} onChange={e => setCodMotivoNC(e.target.value)} className={selectCampo}>{COD_MOTIVO_NC.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
                  </div>
                  <div className="flex flex-col gap-1.5"><Label>Descripción del motivo</Label><Input value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Detalle" /></div>
                </div>
              )}
              {t === '05' && (
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2"><h2 className={tituloSeccion}>Motivos de Débito</h2><Button type="button" variant="outline" size="sm" onClick={agregarMotivoND}><Plus aria-hidden className="size-4" /> Motivo</Button></div>
                  {motivosND.map((m, i) => (
                    <div key={i} className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-2">
                      <div className="flex flex-col gap-1.5"><Label>Razón</Label><Input value={m.razon} onChange={e => { const n = [...motivosND]; n[i].razon = e.target.value; setMotivosND(n); }} placeholder="Interés por mora" /></div>
                      <div className="flex flex-col gap-1.5"><Label>Valor</Label><Input type="number" value={m.valor} onChange={e => { const n = [...motivosND]; n[i].valor = parseFloat(e.target.value) || 0; setMotivosND(n); }} /></div>
                      {motivosND.length > 1 && <div className="flex items-end"><Button type="button" variant="ghost" size="icon" aria-label="Quitar" title="Quitar" onClick={() => setMotivosND(motivosND.filter((_, idx) => idx !== i))}><X aria-hidden className="size-4" /></Button></div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* === RETENCIÓN: IMPUESTOS === */}
          {t === '07' && (
            <div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                <div className="flex flex-col gap-1.5"><Label>Período Fiscal</Label><Input type="month" value={periodoFiscal} onChange={e => setPeriodoFiscal(e.target.value)} /></div>
              </div>
              <div className="flex items-center justify-between mb-3"><h2 className={tituloSeccion}>Retenciones</h2><Button type="button" variant="outline" size="sm" onClick={agregarRetencion}><Plus aria-hidden className="size-4" /> Retención</Button></div>
              {retenciones.map((r, i) => {
                const tipoRet = COD_RETENCION.find(rt => rt.codigo === r.codigo);
                return (
                  <div key={i} className="border border-brand-gray-200 rounded-lg p-3 grid grid-cols-2 md:grid-cols-5 gap-3 mb-2">
                    <div className="flex flex-col gap-1"><Label>Tipo</Label>
                      <select value={r.codigo} onChange={e => handleRetencionChange(i, 'codigo', e.target.value)} className={selectCampo}>{COD_RETENCION.map(rt => <option key={rt.codigo} value={rt.codigo}>{rt.label}</option>)}</select>
                    </div>
                    <div className="flex flex-col gap-1 col-span-2"><Label>Concepto</Label>
                      <select value={r.codigoRetencion} onChange={e => handleRetencionChange(i, 'codigoRetencion', e.target.value)} className={selectCampo}>
                        {(tipoRet?.retenciones || []).map((re: any) => <option key={re.codigoRetencion} value={re.codigoRetencion}>{re.label} ({re.porcentaje}%)</option>)}
                      </select>
                    </div>
                    <div className="flex flex-col gap-1"><Label>Base Imponible</Label><Input type="number" size={1} value={r.baseImponible} onChange={e => handleRetencionChange(i, 'baseImponible', parseFloat(e.target.value) || 0)} /></div>
                    <div className="flex flex-col gap-1"><Label>Valor Ret.</Label><Input type="number" size={1} value={r.valorRetenido} disabled className="text-xs" /></div>
                    {retenciones.length > 1 && <div className="flex items-end"><Button type="button" variant="ghost" size="icon" aria-label="Quitar" title="Quitar" onClick={() => eliminarRetencion(i)}><X aria-hidden className="size-4" /></Button></div>}
                  </div>
                );
              })}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
                <div className="flex flex-col gap-1.5"><Label>Doc. Sustento (código)</Label>
                  <select value={retenciones[0]?.codDocSustento} onChange={e => handleRetencionChange(0, 'codDocSustento', e.target.value)} className={selectCampo}>
                    <option value="01">Factura</option><option value="04">Nota de Crédito</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5"><Label>Doc. Sustento (número)</Label><Input value={retenciones[0]?.numDocSustento} onChange={e => handleRetencionChange(0, 'numDocSustento', e.target.value)} placeholder="001-001-000000001" /></div>
                <div className="flex flex-col gap-1.5"><Label>Fecha doc. sustento</Label><Input type="date" value={retenciones[0]?.fechaEmisionDocSustento} onChange={e => handleRetencionChange(0, 'fechaEmisionDocSustento', e.target.value)} /></div>
              </div>
            </div>
          )}

          {/* === GUÍA DE REMISIÓN === */}
          {t === '06' && (
            <div>
              <h2 className={`${tituloSeccion} mb-3`}>Transportista</h2>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-4">
                <div className="col-span-2"><Label>Tipo ID</Label>
                  <select value={transportista.tipoIdentificacion} onChange={e => setTransportista({ ...transportista, tipoIdentificacion: e.target.value })} className={selectCampo}>{TIPOS_ID.map(ti => <option key={ti.value} value={ti.value}>{ti.label}</option>)}</select>
                </div>
                <div className="col-span-2"><Label>RUC/ID Transportista</Label><Input value={transportista.identificacion} onChange={e => setTransportista({ ...transportista, identificacion: e.target.value })} placeholder="Número" /></div>
                <div><Label>Razón Social</Label><Input value={transportista.razonSocial} onChange={e => setTransportista({ ...transportista, razonSocial: e.target.value })} placeholder="Nombre" /></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                <div><Label>Placa</Label><Input value={transportista.placa} onChange={e => setTransportista({ ...transportista, placa: e.target.value })} placeholder="ABC-1234" /></div>
                <div><Label>Fecha inicio transporte</Label><Input type="date" value={fechaIniTransporte} onChange={e => setFechaIniTransporte(e.target.value)} /></div>
                <div><Label>Fecha fin transporte</Label><Input type="date" value={fechaFinTransporte} onChange={e => setFechaFinTransporte(e.target.value)} /></div>
              </div>
              <h2 className={`${tituloSeccion} mb-3`}>Destinatarios</h2>
              <Button type="button" variant="outline" size="sm" onClick={agregarDestinatario} className="mb-2"><Plus aria-hidden className="size-4" /> Destinatario</Button>
              {destinatarios.map((d, i) => (
                <div key={i} className="border border-brand-gray-200 rounded-lg p-3 mb-2">
                  <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-2">
                    <div><Label className="mb-1.5">ID Destinatario</Label><Input size={1} value={d.identificacion} onChange={e => { const n = [...destinatarios]; n[i].identificacion = e.target.value; setDestinatarios(n); }} /></div>
                    <div><Label className="mb-1.5">Razón Social</Label><Input size={1} value={d.razonSocial} onChange={e => { const n = [...destinatarios]; n[i].razonSocial = e.target.value; setDestinatarios(n); }} /></div>
                    <div><Label className="mb-1.5">Dir. Destino</Label><Input size={1} value={d.dirDestino} onChange={e => { const n = [...destinatarios]; n[i].dirDestino = e.target.value; setDestinatarios(n); }} /></div>
                    <div><Label className="mb-1.5">Motivo</Label><Input size={1} value={d.motivoTraslado} onChange={e => { const n = [...destinatarios]; n[i].motivoTraslado = e.target.value; setDestinatarios(n); }} placeholder="Venta" /></div>
                    <div><Label className="mb-1.5">Doc. Sustento</Label><Input size={1} value={d.numDocSustento} onChange={e => { const n = [...destinatarios]; n[i].numDocSustento = e.target.value; setDestinatarios(n); }} /></div>
                  </div>
                  {destinatarios.length > 1 && <Button type="button" variant="destructive" size="sm" onClick={() => setDestinatarios(destinatarios.filter((_, idx) => idx !== i))}>Eliminar destinatario</Button>}
                </div>
              ))}
            </div>
          )}

          <Button onClick={handleEmitir} disabled={emitiendo || !emisorRuc || !identificacion || !razonSocial} className="h-11 w-full px-6 text-[15px] font-semibold sm:w-auto sm:self-start">
            {emitiendo ? 'Emitiendo...' : `Emitir ${selectedTipo.label}`}
          </Button>
        </Card>

        {resultado && (
          <Card className="gap-3 p-4 md:p-5" role="status">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className={tituloSeccion}>Respuesta del SRI</h2>
              {resultado.estado && <StatusBadge estado={resultado.estado} />}
            </div>
            <dl className="grid gap-2 text-sm">
              {resultado.claveAcceso && <div><dt className="text-brand-gray-600">Clave de acceso</dt><dd className="font-mono text-brand-gray-900 [overflow-wrap:anywhere]">{resultado.claveAcceso}</dd></div>}
              {resultado.numeroAutorizacion && <div><dt className="text-brand-gray-600">Número de autorización</dt><dd className="font-mono text-brand-gray-900 [overflow-wrap:anywhere]">{resultado.numeroAutorizacion}</dd></div>}
              {resultado.error?.mensaje && <div><dt className="text-brand-gray-600">Motivo</dt><dd className="text-brand-gray-900">{resultado.error.mensaje}</dd></div>}
            </dl>
            <details className="text-sm">
              <summary className="cursor-pointer text-brand-gray-600">Ver respuesta completa</summary>
              <pre className="mt-2 overflow-x-auto font-mono text-xs whitespace-pre-wrap text-brand-gray-600">{JSON.stringify(resultado, null, 2)}</pre>
            </details>
          </Card>
        )}
      </main>
    </>
  );
}
