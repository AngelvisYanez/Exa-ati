import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { saveAutorizadoXml } from '@/services/sri-api/comprobante-importer';
import { fechaEmisionIso } from '@/lib/fecha-emision';
import { sriSoapClient } from '@/services/sri-api/sri-soap-client';

export async function POST(req: Request) {
  try {
    const user = await verifyAuth(req);

    // Obtener comprobantes del tenant que estén FIRMADO, PENDIENTE, EN PROCESO o sin respuesta del SRI
    const pending = await db.queryAll(
      `SELECT id, clave_acceso, secuencial, tipo, fecha_emision FROM comprobantes 
       WHERE tenant_id = ? AND estado IN ('PENDIENTE', 'FIRMADO', 'EN PROCESO', 'EN_PROCESO', 'PPR', 'TIMEOUT_SRI')`,
      [user.tenantId]
    );

    if (pending.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No hay comprobantes pendientes de autorización',
        processed: 0,
        results: []
      });
    }

    const results = [];

    for (const doc of pending) {
      try {
        const response = await sriSoapClient.autorizarComprobante(doc.clave_acceso);

        if (response.autorizaciones && response.autorizaciones.autorizacion) {
          const auth = Array.isArray(response.autorizaciones.autorizacion)
            ? response.autorizaciones.autorizacion[0]
            : response.autorizaciones.autorizacion;

          if (auth.estado === 'AUTORIZADO') {
            await db.query(
              `UPDATE comprobantes SET 
                estado = 'AUTORIZADO', 
                estado_sri = 'AUTORIZADO', 
                fecha_autorizacion = ?, 
                numero_autorizacion = ?, 
                updated_at = NOW() 
               WHERE id = ?`,
              [
                auth.fechaAutorizacion ? new Date(auth.fechaAutorizacion) : new Date(),
                auth.numeroAutorizacion || doc.clave_acceso,
                doc.id
              ]
            );

            if (typeof auth.comprobante === 'string' && auth.comprobante) {
              const fecha = new Date(fechaEmisionIso(doc.fecha_emision) || Date.now());
              await saveAutorizadoXml(doc.id, doc.clave_acceso.substring(10, 23), doc.clave_acceso, fecha, auth.comprobante)
                .catch((e) => console.warn('[Retry] No se pudo guardar el XML autorizado:', e instanceof Error ? e.message : e));
            }

            results.push({
              secuencial: doc.secuencial,
              claveAcceso: doc.clave_acceso,
              estado: 'AUTORIZADO',
              success: true
            });
          } else if (['NO AUTORIZADO', 'RECHAZADO', 'DEVUELTA'].includes(auth.estado)) {
            await db.query(
              'UPDATE comprobantes SET estado = ?, estado_sri = ?, updated_at = NOW() WHERE id = ?',
              [auth.estado, auth.estado, doc.id]
            );

            results.push({
              secuencial: doc.secuencial,
              claveAcceso: doc.clave_acceso,
              estado: auth.estado,
              success: false,
              mensaje: 'SRI retornó estado no autorizado'
            });
          } else {
            // «EN PROCESO» también es lo que devuelve el cliente cuando el SRI no contesta: no se guarda.
            results.push({
              secuencial: doc.secuencial,
              claveAcceso: doc.clave_acceso,
              estado: 'PENDIENTE',
              success: false,
              mensaje: 'El SRI todavía no responde'
            });
          }
        } else {
          results.push({
            secuencial: doc.secuencial,
            claveAcceso: doc.clave_acceso,
            estado: 'PENDIENTE',
            success: false,
            mensaje: 'Aún en proceso o sin respuesta de autorización'
          });
        }
      } catch (err: any) {
        results.push({
          secuencial: doc.secuencial,
          claveAcceso: doc.clave_acceso,
          estado: 'PENDIENTE',
          success: false,
          error: err.message || 'Error en conexión SOAP'
        });
      }
    }

    const authorizedCount = results.filter(r => r.estado === 'AUTORIZADO').length;

    return NextResponse.json({
      success: true,
      processed: pending.length,
      authorizedCount,
      results
    });
  } catch (error: any) {
    console.error('[Retry Pending Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error interno del servidor al procesar reintentos' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
