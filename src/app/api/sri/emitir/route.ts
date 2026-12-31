import { CupoAtiAgotado, reservarConsumoAti } from "@/services/billing/consumos-ati";
import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { claveAccesoService } from '@/services/sri-api/clave-acceso';
import { xmlBuilder } from '@/services/sri-api/xml-builder';
import { xmlSigner } from '@/services/sri-api/xml-signer';
import { xmlStorage } from '@/services/sri-api/xml-storage';
import { sriSoapClient } from '@/services/sri-api/sri-soap-client';
import { sumarIva } from '@/services/sri-api/totales-xml';
import { classifySriError } from '@/services/sri-api/sri-error-handler';
import { saveAutorizadoXml } from '@/services/sri-api/comprobante-importer';
import {
  autoCrearCuentaPorCobrarDesdeFactura,
  autoCrearCuentaPorPagarDesdeCompra,
} from '@/services/sri-api/cuentas';
import { pickEncryptedCertPassword } from '@/lib/emisor-cert';
import { forbiddenResponse, requireModule } from '@/services/sri-api/rbac';
import { configEstablecimiento, registrarSecuencialUsado, tomarSiguienteSecuencial } from '@/services/sri-api/series-store';
import { respuestaCatalogo } from '@/app/api/inventario/_lib/respuesta';
import { CatalogoInvalido, CatalogoSinMigrar } from '@/services/sri-api/catalogo-productos';
import { enlazarFactura, exigirFacturable } from '@/services/sri-api/cotizaciones';
import { normalizarCodigoSerie, separarSerie } from '@/lib/series-comprobante';

const BUILDERS: Record<string, (data: any) => string> = {
  '01': xmlBuilder.buildFactura.bind(xmlBuilder),
  '03': xmlBuilder.buildLiquidacionCompra.bind(xmlBuilder),
  '04': xmlBuilder.buildNotaCredito.bind(xmlBuilder),
  '05': xmlBuilder.buildNotaDebito.bind(xmlBuilder),
  '06': xmlBuilder.buildGuiaRemision.bind(xmlBuilder),
  '07': xmlBuilder.buildRetencion.bind(xmlBuilder),
};

const TIPOS_SOPORTADOS = Object.keys(BUILDERS);

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);
    await requireModule(user, 'emitir');
    const body = await req.json();

    const { tipo, emisorRuc, ambiente: ambienteOverride, serie: seriePedida, puntoEmision: puntoPedido, datos } = body;

    if (!tipo || !emisorRuc || !datos) {
      return NextResponse.json(
        { message: 'Faltan campos requeridos: tipo, emisorRuc, datos' },
        { status: 400 }
      );
    }

    if (!TIPOS_SOPORTADOS.includes(tipo)) {
      return NextResponse.json(
        { message: `Tipo de comprobante no soportado: ${tipo}. Soportados: ${TIPOS_SOPORTADOS.join(', ')}` },
        { status: 400 }
      );
    }

    const emisor = await db.queryOne<any>(
      `SELECT id, ruc, razon_social, nombre_comercial, ambiente, tipo_emision,
              establecimiento, punto_emision, dir_matriz,
              agente_retencion, contribuyente_rimpe, obligado_contabilidad,
              certificado_p12, password_certificado, certificado_password_encrypted
       FROM emisores
       WHERE ruc = ? AND tenant_id = ? AND activo = true`,
      [emisorRuc, user.tenantId]
    );

    if (!emisor) {
      return NextResponse.json(
        { message: `Emisor con RUC ${emisorRuc} no encontrado o inactivo` },
        { status: 404 }
      );
    }

    if (!emisor.establecimiento || !emisor.punto_emision) {
      return NextResponse.json(
        { message: `El emisor ${emisorRuc} no tiene configurados establecimiento y punto de emisión` },
        { status: 400 }
      );
    }

    const serieElegida = separarSerie(String(seriePedida ?? ''));
    const establecimiento = serieElegida?.establecimiento || emisor.establecimiento.padStart(3, '0');
    const puntoEmision = serieElegida?.puntoEmision
      || normalizarCodigoSerie(String(puntoPedido ?? ''))
      || emisor.punto_emision.padStart(3, '0');
    const serie = `${establecimiento}-${puntoEmision}`;
    const configEstab = await configEstablecimiento(emisor.id, establecimiento);
    const ambiente = configEstab.ambiente || ambienteOverride || emisor.ambiente;

    if (!ambiente) {
      return NextResponse.json(
        { message: `El emisor ${emisorRuc} no tiene configurado el ambiente (1=Pruebas, 2=Producción)` },
        { status: 400 }
      );
    }

    if (!emisor.certificado_p12 || !pickEncryptedCertPassword(emisor)) {
      return NextResponse.json(
        {
          message: `El emisor ${emisorRuc} no tiene certificado digital configurado. Súbelo en Configuración.`,
        },
        { status: 400 }
      );
    }

    const builder = BUILDERS[tipo];
    if (!builder) {
      return NextResponse.json(
        { message: `No hay builder para el tipo ${tipo}` },
        { status: 500 }
      );
    }

    const destinoDireccion = tipo === '07' ? datos.infoCompRetencion : datos;
    if (destinoDireccion && typeof destinoDireccion === 'object' && !String(destinoDireccion.dirEstablecimiento ?? '').trim()) {
      if (configEstab.direccion) destinoDireccion.dirEstablecimiento = configEstab.direccion;
    }
    const cotizacionId = tipo === '01' && body.cotizacionId ? await exigirFacturable(user.tenantId, body.cotizacionId) : null;
    const pedido = String(datos.secuencial ?? '').trim();
    const secuencial = pedido
      ? pedido.padStart(9, '0')
      : await tomarSiguienteSecuencial(emisor.id, tipo, serie);
    if (pedido) {
      const usado = Number(pedido.replace(/\D/g, ''));
      if (Number.isInteger(usado) && usado > 0) {
        await registrarSecuencialUsado(emisor.id, tipo, serie, usado);
      }
    }

    const claveAcceso = claveAccesoService.generate({
      fechaEmision: new Date(datos.fechaEmision),
      tipoComprobante: tipo,
      ruc: emisor.ruc,
      ambiente,
      establecimiento,
      puntoEmision,
      secuencial,
    });

    const infoTributaria = {
      ambiente,
      tipoEmision: emisor.tipo_emision || '1',
      razonSocial: emisor.razon_social,
      nombreComercial: emisor.nombre_comercial || undefined,
      ruc: emisor.ruc,
      claveAcceso,
      codDoc: tipo,
      estab: establecimiento,
      ptoEmi: puntoEmision,
      secuencial,
      dirMatriz: emisor.dir_matriz || '',
      agenteRetencion: emisor.agente_retencion || undefined,
      contribuyenteRimpe: emisor.contribuyente_rimpe || undefined,
    };

    const wrapInfo: Record<string, string> = {
      '01': 'infoFactura',
      '03': 'infoLiquidacionCompra',
      '04': 'infoNotaCredito',
      '05': 'infoNotaDebito',
      '06': 'infoGuiaRemision',
    };
    const infoKey = wrapInfo[tipo];
    const dataComprobante = infoKey
      ? {
          infoTributaria,
          [infoKey]: datos,
          detalles: datos.detalles,
          destinatarios: datos.destinatarios,
          ...(Array.isArray(datos.infoAdicional) && datos.infoAdicional.length > 0
            ? { infoAdicional: datos.infoAdicional }
            : {}),
        }
      : { infoTributaria, ...datos };

    const xmlSinFirma = builder(dataComprobante);

    const xmlFirmado = await xmlSigner.signXmlForEmisor(xmlSinFirma, emisor.ruc);

    try {
      await reservarConsumoAti(user.tenantId, "emision", claveAcceso, user.planCodigo);
    } catch (error) {
      if (error instanceof CupoAtiAgotado) {
        return NextResponse.json({ message: error.message }, { status: 409 });
      }
      throw error;
    }
    const fechaEmision = new Date(datos.fechaEmision);
    xmlStorage.saveAllXmls(emisor.ruc, claveAcceso, fechaEmision, xmlSinFirma, xmlFirmado);

    const comprobanteId = await db.insert('comprobantes', {
      emisor_id: emisor.id,
      tenant_id: user.tenantId,
      clave_acceso: claveAcceso,
      tipo,
      serie: `${establecimiento}-${puntoEmision}`,
      secuencial,
      ambiente,
      fecha_emision: fechaEmision.toISOString().split('T')[0],
      estado: 'FIRMADO',
      estado_sri: 'FIRMADO',
      importe_total: datos.importeTotal || 0,
      total_sin_impuesto: datos.totalSinImpuestos || 0,
      // Sin estos datos los informes deducen el IVA como total − subtotal y contarían la propina.
      ...(tipo === '01'
        ? {
            subtotal_sin_impuesto: datos.totalSinImpuestos || 0,
            total_iva: sumarIva({ totalConImpuestos: { totalImpuesto: datos.totalConImpuestos } }),
            propina: datos.propina || 0,
          }
        : {}),
      receptor_identificacion: datos.identificacionComprador || datos.identificacionProveedor || '',
      receptor_razon_social: datos.razonSocialComprador || datos.razonSocialProveedor || '',
      emisor_ruc: emisor.ruc,
      emisor_razon_social: emisor.razon_social,
    });

    if (cotizacionId && user.tenantId) await enlazarFactura(user.tenantId, cotizacionId, comprobanteId?.id);

    const result = await sriSoapClient.enviarYAutorizar(xmlFirmado, claveAcceso);

    await db.query(
      `UPDATE comprobantes SET
        estado = ?,
        estado_sri = ?,
        fecha_autorizacion = ?,
        numero_autorizacion = ?,
        updated_at = NOW()
       WHERE id = ?`,
      [
        result.estado,
        result.estado,
        result.fechaAutorizacion ? new Date(result.fechaAutorizacion) : null,
        result.numeroAutorizacion || null,
        comprobanteId?.id,
      ]
    );

    if (result.estado === 'AUTORIZADO' && result.xmlAutorizado && comprobanteId?.id) {
      await saveAutorizadoXml(
        comprobanteId.id,
        emisor.ruc,
        claveAcceso,
        fechaEmision,
        result.xmlAutorizado
      );
    } else if (result.estado === 'AUTORIZADO' && result.xmlAutorizado) {
      xmlStorage.saveXml(emisor.ruc, claveAcceso, fechaEmision, 'autorizado', result.xmlAutorizado);
    }

    // Genera cuentas por cobrar/pagar cuando el documento se emite a crédito (plazo > 0)
    if (user.tenantId) {
      const plazo =
        Number(datos.plazo) ||
        Number(datos.pagos?.[0]?.plazo) ||
        0;
      const importeTotal = Number(datos.importeTotal || 0);

      if (tipo === '01' && plazo > 0 && importeTotal > 0) {
        await autoCrearCuentaPorCobrarDesdeFactura({
          tenantId: user.tenantId,
          emisorRuc: emisor.ruc,
          comprobanteId: comprobanteId?.id || null,
          claveAcceso,
          serie: `${establecimiento}-${puntoEmision}`,
          secuencial,
          fechaEmision: new Date(datos.fechaEmision),
          plazo,
          importeTotal,
          cliente: {
            tipoIdentificacion: datos.tipoIdentificacionComprador,
            identificacion: datos.identificacionComprador,
            razonSocial: datos.razonSocialComprador,
            email: datos.emailComprador,
          },
        }).catch((err: any) => {
          console.error('[Auto CxC emitir]', err?.message);
        });
      } else if (tipo === '03' && plazo > 0 && importeTotal > 0) {
        await autoCrearCuentaPorPagarDesdeCompra({
          tenantId: user.tenantId,
          emisorRuc: emisor.ruc,
          comprobanteId: comprobanteId?.id || null,
          claveAcceso,
          serie: `${establecimiento}-${puntoEmision}`,
          secuencial,
          fechaEmision: new Date(datos.fechaEmision),
          plazo,
          importeTotal,
          proveedor: {
            tipoIdentificacion: datos.tipoIdentificacionProveedor,
            identificacion: datos.identificacionProveedor,
            razonSocial: datos.razonSocialProveedor,
          },
        }).catch((err: any) => {
          console.error('[Auto CxP emitir]', err?.message);
        });
      }
    }

    const errorClassified = classifySriError(result.mensajes, result.estado === 'EN_PROCESO' ? 'autorizacion' : 'recepcion');

    return NextResponse.json({
      success: result.success || result.estado === 'EN_PROCESO',
      claveAcceso,
      estado: result.estado,
      numeroAutorizacion: result.numeroAutorizacion,
      fechaAutorizacion: result.fechaAutorizacion,
      mensajes: result.mensajes,
      error: errorClassified
        ? { tipo: errorClassified.tipo, accion: errorClassified.accion, mensaje: errorClassified.mensaje }
        : undefined,
      requierePolling: result.estado === 'EN_PROCESO',
      comprobanteId: comprobanteId?.id,
    });
  } catch (error: any) {
    if (error instanceof CatalogoInvalido || error instanceof CatalogoSinMigrar) return respuestaCatalogo(error, 'Emitir Error');
    console.error('[Emitir Error]', error);
    if (error?.message?.includes('Acceso denegado')) return forbiddenResponse(error.message);
    return NextResponse.json(
      {
        success: false,
        message: error.message || 'Error interno del servidor al emitir el comprobante',
        error: {
          tipo: 'ERROR_CONEXION',
          accion: 'REINTENTAR',
          mensaje: error.message,
        },
      },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
