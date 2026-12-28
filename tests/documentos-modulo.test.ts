import fs from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ user: {} as Record<string, unknown>, queryOne: vi.fn(), queryAll: vi.fn(), query: vi.fn(), autorizar: vi.fn(), guardar: vi.fn(), ride: vi.fn() }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => m.user }));
vi.mock('@/services/sri-api/db', () => ({ db: { queryOne: m.queryOne, queryAll: m.queryAll, query: m.query } }));
vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: async () => '1790000000001' }));
vi.mock('@/services/sri-api/sri-soap-client', () => ({ sriSoapClient: { autorizarComprobante: m.autorizar } }));
vi.mock('@/services/sri-api/comprobante-importer', () => ({ saveAutorizadoXml: m.guardar }));
vi.mock('@/services/sri-api/ride-pdf', () => ({ generateRidePdf: m.ride, extractRideDataFromParsed: () => ({ detalles: [] }) }));

import { GET as pdf } from '@/app/api/sri/comprobantes/[claveAcceso]/pdf/route';
import { GET as xml } from '@/app/api/sri/comprobantes/[claveAcceso]/xml/route';
import { GET as detalle } from '@/app/api/sri/comprobantes/[claveAcceso]/route';
import { GET as listar } from '@/app/api/sri/comprobantes/route';
import { POST as reintentar } from '@/app/api/sri/comprobantes/retry-pending/route';
import { resumirDocumentos } from '@/lib/documentos-resumen';
import { esFechaIso, fechaEmisionIso } from '@/lib/fecha-emision';
import { leerTotalesXml, sumarIva } from '@/services/sri-api/totales-xml';

const CLAVE = '1'.repeat(49);
const pedir = (ruta: typeof pdf, clave = CLAVE) => ruta(new Request('http://localhost/x'), { params: Promise.resolve({ claveAcceso: clave }) });

beforeEach(() => {
  vi.restoreAllMocks();
  for (const f of [m.queryOne, m.queryAll, m.query, m.autorizar, m.guardar, m.ride]) f.mockReset();
  m.guardar.mockResolvedValue('ruta');
  m.user = { sub: 'u', rol: 'ADMIN', tenantId: 'mio', planCodigo: 'empresarial' };
});

describe('acceso a un comprobante', () => {
  it.each([['pdf', pdf], ['xml', xml], ['detalle', detalle]] as const)('%s: niega un comprobante ajeno sin tocar el disco', async (_n, ruta) => {
    m.queryOne.mockResolvedValue(null);
    const disco = vi.spyOn(fs, 'existsSync');
    expect((await pedir(ruta)).status).toBe(404);
    expect(disco).not.toHaveBeenCalled();
    expect(m.ride).not.toHaveBeenCalled();
    expect(m.queryOne.mock.calls[0][1]).toEqual([CLAVE, 'mio', '1790000000001', '1790000000001', 'mio']);
  });
  it('con plan ATI solo vale la empresa activa', async () => {
    m.user.planCodigo = 'ati-total';
    m.queryOne.mockResolvedValue(null);
    await pedir(pdf);
    expect(m.queryOne.mock.calls[0][1]).toEqual([CLAVE, 'mio']);
  });
  it('rechaza claves que no son 49 dígitos', async () => {
    expect((await pedir(xml, '../../package'.padEnd(49, '0'))).status).toBe(400);
    expect(m.queryOne).not.toHaveBeenCalled();
  });
});

describe('totales del XML', () => {
  const iva = (...valores: [string, string][]) => ({ totalConImpuestos: { totalImpuesto: valores.map(([codigo, valor]) => ({ codigo, valor })) } });
  it('suma el IVA aunque la tarifa 0 % venga primero y no cuenta el ICE', () => {
    expect(sumarIva(iva(['2', '0.00'], ['2', '1.50'], ['3', '9.00']))).toBe(1.5);
  });
  it('no toma la propina como IVA', () => {
    expect(leerTotalesXml('01', { totalSinImpuestos: '10', propina: '1', importeTotal: '12.50', ...iva(['2', '1.50']) })).toMatchObject({ iva: 1.5, propina: 1, importeTotal: 12.5 });
    expect(leerTotalesXml('01', { totalSinImpuestos: '10', propina: '1', importeTotal: '12.50' }).iva).toBe(1.5);
  });
  it('encuentra los totales que las liquidaciones y notas de débito propias llevan fuera de la cabecera', () => {
    const cabecera = { totalSinImpuestos: '10' };
    expect(leerTotalesXml('03', cabecera, { importeTotal: '11.50', ...iva(['2', '1.50']) })).toMatchObject({ subtotal: 10, iva: 1.5, importeTotal: 11.5 });
    expect(leerTotalesXml('05', { ...cabecera, valorTotal: '11.50' }, { impuestos: { impuesto: { codigo: '2', valor: '1.50' } } })).toMatchObject({ iva: 1.5, importeTotal: 11.5 });
    expect(leerTotalesXml('03', { ...cabecera, importeTotal: '11.50' }, { importeTotal: '99' }).importeTotal).toBe(11.5);
  });
  it('lee el IVA de notas de crédito, de débito y liquidaciones', () => {
    expect(leerTotalesXml('04', { totalSinImpuestos: '10', valorModificacion: '11.50', ...iva(['2', '1.50']) })).toMatchObject({ iva: 1.5, importeTotal: 11.5 });
    expect(leerTotalesXml('05', { totalSinImpuestos: '10', valorTotal: '11.50', impuestos: { impuesto: { codigo: '2', valor: '1.50' } } })).toMatchObject({ iva: 1.5, importeTotal: 11.5 });
    expect(leerTotalesXml('03', { totalSinImpuestos: '10', importeTotal: '11.50', ...iva(['2', '1.50']) }).iva).toBe(1.5);
  });
});

describe('fecha de emisión', () => {
  it('es el mismo día en Ecuador aunque el servidor use otra zona horaria', () => {
    const zona = process.env.TZ;
    try {
      for (const tz of ['UTC', 'America/Guayaquil', 'Europe/Madrid']) {
        process.env.TZ = tz;
        const iso = fechaEmisionIso(new Date(2026, 11, 1));
        expect(iso).toBe('2026-12-01T12:00:00.000Z');
        expect(new Date(iso!).toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil', day: 'numeric' })).toBe('1');
      }
    } finally {
      if (zona === undefined) delete process.env.TZ; else process.env.TZ = zona;
    }
    expect(fechaEmisionIso('2026-12-01')).toBe('2026-12-01T12:00:00.000Z');
    expect(fechaEmisionIso(null)).toBeNull();
    expect([esFechaIso('2026-02-31'), esFechaIso('foo'), esFechaIso('2026-02-28')]).toEqual([false, false, true]);
  });
});

describe('listado', () => {
  it('tolera límites inválidos y rechaza fechas inválidas', async () => {
    m.queryAll.mockResolvedValue([]);
    m.queryOne.mockResolvedValue({ total: '0' });
    m.query.mockResolvedValue({ rows: [] });
    const r = await listar(new Request('http://localhost/x?limit=abc&page=0'));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ meta: { page: 1, limit: 20 } });
    expect((await listar(new Request('http://localhost/x?fechaDesde=foo'))).status).toBe(400);
  });
});

describe('consultar pendientes', () => {
  const pendiente = { id: 'c', clave_acceso: CLAVE, secuencial: '1', tipo: '01', fecha_emision: new Date(2026, 11, 1) };
  const responder = (autorizacion: unknown) => m.autorizar.mockResolvedValue({ autorizaciones: { autorizacion } });
  const post = () => reintentar(new Request('http://localhost/x', { method: 'POST' }));
  beforeEach(() => m.queryAll.mockResolvedValue([pendiente]));

  it('no cambia el estado cuando el SRI no contesta', async () => {
    responder({ estado: 'EN PROCESO', mensajes: {} });
    expect(await (await post()).json()).toMatchObject({ processed: 1, authorizedCount: 0 });
    expect(m.query).not.toHaveBeenCalled();
  });
  it('al autorizar guarda también el XML', async () => {
    responder({ estado: 'AUTORIZADO', comprobante: '<factura/>', numeroAutorizacion: CLAVE });
    expect(await (await post()).json()).toMatchObject({ authorizedCount: 1 });
    expect(m.guardar).toHaveBeenCalledWith('c', '1'.repeat(13), CLAVE, expect.any(Date), '<factura/>');
  });
  it('guarda un rechazo definitivo', async () => {
    responder({ estado: 'NO AUTORIZADO' });
    await post();
    expect(m.query.mock.calls[0][1]).toEqual(['NO AUTORIZADO', 'NO AUTORIZADO', 'c']);
  });
});

it('las ventas y compras no suman notas de crédito, retenciones ni liquidaciones', () => {
  const doc = (tipoComprobante: string, ruc: string, importeTotal: number, estado = 'AUTORIZADO') =>
    ({ tipoComprobante, importeTotal, estado, emisor: { ruc, razonSocial: '', nombreComercial: '' } });
  expect(resumirDocumentos([doc('01', 'yo', 100), doc('04', 'yo', 10), doc('03', 'yo', 5), doc('07', 'otro', 3), doc('01', 'otro', 40, 'PENDIENTE')], 'yo'))
    .toEqual({ ventas: 100, compras: 40, retenciones: 1, noAutorizados: 1 });
});
