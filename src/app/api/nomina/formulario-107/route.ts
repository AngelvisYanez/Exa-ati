import { NextRequest, NextResponse } from 'next/server';
import { verifyAuth, requireTenantId } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { generateF107Pdf, generateF107Xml, Formulario107Data } from '@/services/nomina/f107-generator';
import { getUserRuc } from '@/services/sri-api/user-resolver';
import { requireModule } from '@/services/sri-api/rbac';

export async function POST(req: NextRequest) {
  try {
    const user = await verifyAuth(req);
    await requireModule(user, 'nomina');
    const tenantId = requireTenantId(user);
    const body = await req.json();
    const { anioFiscal, cedula, format = 'pdf' } = body;

    const year = Number(anioFiscal);
    if (!Number.isInteger(year) || year < 2000 || year > 2100 || !/^\d{10}$/.test(String(cedula)) || !['pdf', 'xml'].includes(format)) {
      return NextResponse.json(
        { message: 'Indica un año fiscal, una cédula válida y un formato PDF o XML.' },
        { status: 400 }
      );
    }

    // Obtener emisor
    const linkedRuc = await getUserRuc(user, req);
    const emisor = await db.queryOne<any>(
      `SELECT ruc, razon_social, nombre_comercial
       FROM emisores
       WHERE tenant_id = $1 AND ruc = $2 AND activo = true
       LIMIT 1`,
      [tenantId, linkedRuc]
    );
    if (!emisor) return NextResponse.json({ message: 'Vincula el emisor de esta empresa antes de generar el formulario.' }, { status: 422 });

    const empleado = await db.queryOne<{ nombres: string; apellidos: string }>(
      'SELECT nombres, apellidos FROM empleados WHERE tenant_id = $1 AND cedula = $2', [tenantId, cedula],
    );
    if (!empleado) return NextResponse.json({ message: 'El empleado no pertenece a la empresa activa.' }, { status: 404 });

    // Obtener acumulados de planillas del año
    const startPeriod = year * 100 + 1;
    const endPeriod = year * 100 + 12;

    const planillas = await db.queryAll<any>(
      'SELECT * FROM planillas_iess WHERE tenant_id = $1 AND cedula = $2 AND periodo >= $3 AND periodo <= $4',
      [tenantId, cedula, startPeriod, endPeriod]
    );

    if (!planillas.length) return NextResponse.json({ message: 'El empleado no tiene planillas registradas para ese año fiscal.' }, { status: 422 });
    const sueldosSalarios301 = planillas.reduce((total, row) => total + Number(row.sueldo ?? 0), 0);
    const aporteIess351 = planillas.reduce((total, row) => total + Number(row.aporte_individual ?? 0), 0);

    const f107Data: Formulario107Data = {
      anioFiscal: year,
      emisor: {
        ruc: emisor.ruc,
        razonSocial: emisor.razon_social || '',
        nombreComercial: emisor.nombre_comercial,
      },
      empleado: {
        cedula,
        nombres: empleado.nombres,
        apellidos: empleado.apellidos,
        cargasFamiliares: body.cargasFamiliares ?? 0,
      },
      sueldosSalarios301,
      horasExtrasComisiones303: 0,
      utilidades305: body.utilidades ?? 0,
      aporteIess351,
      gastosPersonales: body.gastosPersonales,
      impuestoRetenido401: body.impuestoRetenido ?? 0,
    };

    if (format === 'xml') {
      const xmlStr = generateF107Xml(f107Data);
      return new NextResponse(xmlStr, {
        headers: {
          'Content-Type': 'application/xml',
          'Content-Disposition': `attachment; filename="F107_${cedula}_${anioFiscal}.xml"`,
        },
      });
    }

    const pdfBuffer = await generateF107Pdf(f107Data);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="F107_${cedula}_${anioFiscal}.pdf"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { message: error.message || 'Error al generar Formulario 107 SRI' },
      { status: error.message?.startsWith('No autorizado') ? 401 : error.message?.includes('Acceso denegado') ? 403 : 500 }
    );
  }
}
