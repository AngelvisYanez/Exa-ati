import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { buscarComprobanteVisible, esClaveAcceso } from '@/services/sri-api/acceso-comprobante';
import { resolveComprobanteXml } from '@/services/sri-api/comprobante-xml-resolver';
import { extractRideDataFromParsed } from '@/services/sri-api/ride-pdf';
import { xmlBuilder } from '@/services/sri-api/xml-builder';
import { fechaEmisionIso } from '@/lib/fecha-emision';

const TIPO_COMPROBANTE_DESCRIPCIONES: Record<string, string> = {
  '01': 'FACTURA',
  '03': 'LIQUIDACIÓN DE COMPRA',
  '04': 'NOTA DE CRÉDITO',
  '05': 'NOTA DE DÉBITO',
  '06': 'GUÍA DE REMISIÓN',
  '07': 'COMPROBANTE DE RETENCIÓN',
};

async function leerDetalles(xml: string) {
  try {
    let raiz: any = await xmlBuilder.parseXml(xml);
    const interno = raiz?.autorizacion?.comprobante;
    if (interno) raiz = typeof interno === 'string' ? await xmlBuilder.parseXml(interno) : interno;
    return extractRideDataFromParsed(raiz).detalles.map((d, indice) => ({
      id: indice + 1,
      codigoPrincipal: d.codigo,
      descripcion: d.descripcion,
      cantidad: d.cantidad,
      precioUnitario: d.precioUnitario,
      descuento: d.descuento,
      subtotal: d.subtotal,
    }));
  } catch {
    return [];
  }
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ claveAcceso: string }> }
) {
  try {
    const user = await verifyAuth(req);
    const { claveAcceso } = await params;

    if (!esClaveAcceso(claveAcceso)) {
      return NextResponse.json({ message: 'La clave de acceso debe tener 49 dígitos' }, { status: 400 });
    }

    // El permiso se comprueba antes de leer archivos: están guardados por clave, no por empresa.
    const visible = await buscarComprobanteVisible(user, claveAcceso, req);
    if (!visible) {
      return NextResponse.json({ message: 'Comprobante no encontrado' }, { status: 404 });
    }

    const comprobante = await db.queryOne<any>(
      `SELECT 
        c.*,
        COALESCE(e.ruc, c.emisor_ruc) as ruc_emisor,
        COALESCE(e.razon_social, c.emisor_razon_social) as razon_social_emisor,
        c.serie as serie_completa,
        COALESCE(c.subtotal_sin_impuesto, c.total_sin_impuesto) as subtotal,
        c.importe_total as total,
        c.total_iva as total_impuestos
      FROM comprobantes c
      LEFT JOIN emisores e ON c.emisor_id = e.id
      WHERE c.id = ?`,
      [visible.id]
    );

    if (!comprobante) {
      return NextResponse.json(
        { message: `Comprobante ${claveAcceso} no encontrado` },
        { status: 404 }
      );
    }

    // Las líneas salen del XML guardado, que es el documento que autorizó el SRI.
    const xml = await resolveComprobanteXml(claveAcceso, { comprobanteId: visible.id, fetchFromSri: false });
    const detalles = xml ? await leerDetalles(xml) : [];

    return NextResponse.json({
      id: comprobante.id,
      claveAcceso: comprobante.clave_acceso,
      tipoComprobante: comprobante.tipo,
      tipoComprobanteDescripcion: TIPO_COMPROBANTE_DESCRIPCIONES[comprobante.tipo] || comprobante.tipo,
      ambiente: comprobante.ambiente,
      fechaEmision: fechaEmisionIso(comprobante.fecha_emision),
      establecimiento: comprobante.serie_completa?.split('-')[0] || null,
      puntoEmision: comprobante.serie_completa?.split('-')[1] || null,
      secuencial: comprobante.secuencial,
      rucEmisor: comprobante.ruc_emisor,
      razonSocialEmisor: comprobante.razon_social_emisor,
      identificacionComprador: comprobante.receptor_identificacion,
      razonSocialComprador: comprobante.receptor_razon_social,
      subtotal: parseFloat(comprobante.subtotal) || 0,
      totalImpuestos: parseFloat(comprobante.total_impuestos) || 0,
      total: parseFloat(comprobante.total) || 0,
      estado: comprobante.estado,
      fechaAutorizacion: comprobante.fecha_autorizacion,
      numAutorizacion: comprobante.numero_autorizacion,
      createdAt: comprobante.created_at,
      updatedAt: comprobante.updated_at,
      detalles,
      infoAdicional: [],
      xmlDisponible: Boolean(xml),
      documentosRelacionados: comprobante.documentos_relacionados || null,
    });
  } catch (error: any) {
    console.error('[Get Comprobante Detail Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error interno del servidor' },
      { status: error.message?.startsWith('No autorizado') ? 401 : error.message?.startsWith('Acceso denegado') ? 403 : 500 }
    );
  }
}
