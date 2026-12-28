import { NextResponse } from 'next/server';
import { verifyAuth } from '@/services/sri-api/auth-helper';
import { buscarComprobanteVisible, esClaveAcceso } from '@/services/sri-api/acceso-comprobante';
import { resolveComprobanteXml } from '@/services/sri-api/comprobante-xml-resolver';
import fs from 'fs';
import path from 'path';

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

    // Servir XML real descargado por el worker si existe
    const localXmlPath = path.join(process.cwd(), 'downloads', 'XML', `${claveAcceso}.xml`);
    if (fs.existsSync(localXmlPath)) {
      const xmlBuffer = fs.readFileSync(localXmlPath, 'utf8');
      return new Response(xmlBuffer, {
        status: 200,
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Content-Disposition': `attachment; filename="${claveAcceso}.xml"`,
        },
      });
    }

    const xmlContent = await resolveComprobanteXml(claveAcceso, {
      comprobanteId: visible.id,
      fetchFromSri: false,
    });

    if (!xmlContent) {
      return NextResponse.json(
        {
          message: `XML no disponible localmente para ${claveAcceso}. Vuelve a descargarlo desde el portal SRI (Descarga Masiva) o importa el XML.`,
        },
        { status: 404 }
      );
    }

    return new Response(xmlContent, {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Content-Disposition': `attachment; filename="${claveAcceso}.xml"`,
      },
    });
  } catch (error: any) {
    console.error('[Get Comprobante XML Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error interno del servidor' },
      { status: error.message?.startsWith('No autorizado') ? 401 : error.message?.startsWith('Acceso denegado') ? 403 : 500 }
    );
  }
}
