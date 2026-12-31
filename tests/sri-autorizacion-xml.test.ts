import { describe, expect, it, vi } from 'vitest';
import {
  buildAutorizacionEnvelope,
  fetchAutorizacionXml,
  fetchAutorizacionXmls,
  parseAutorizacionResponse,
} from '@/services/scraping/sri-autorizacion-xml';
import { parseXmlComprobante } from '@/services/sri-api/comprobante-importer';

// Clave de producción (dígito 24 = '2'), factura (01) del RUC 1790012345001.
const CLAVE = '0101202601179001234500120010010000000011234567811';

const factura = `<?xml version="1.0" encoding="UTF-8"?>
<factura id="comprobante" version="1.1.0"><infoTributaria><ambiente>2</ambiente><tipoEmision>1</tipoEmision>
<razonSocial>PROVEEDOR &amp; CIA</razonSocial><ruc>1790012345001</ruc><claveAcceso>${CLAVE}</claveAcceso>
<codDoc>01</codDoc><estab>001</estab><ptoEmi>001</ptoEmi><secuencial>000000001</secuencial><dirMatriz>Quito</dirMatriz></infoTributaria>
<infoFactura><fechaEmision>01/01/2026</fechaEmision><tipoIdentificacionComprador>04</tipoIdentificacionComprador>
<razonSocialComprador>CLIENTE</razonSocialComprador><identificacionComprador>0990000000001</identificacionComprador>
<totalSinImpuestos>100.00</totalSinImpuestos><totalDescuento>0.00</totalDescuento><totalConImpuestos><totalImpuesto><codigo>2</codigo><codigoPorcentaje>4</codigoPorcentaje><baseImponible>100.00</baseImponible><valor>15.00</valor></totalImpuesto></totalConImpuestos>
<importeTotal>115.00</importeTotal></infoFactura></factura>`;

function soapResponse(autorizaciones: string): string {
  return `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>
<ns2:autorizacionComprobanteResponse xmlns:ns2="http://ec.gob.sri.ws.autorizacion"><RespuestaAutorizacionComprobante>
<claveAccesoConsultada>${CLAVE}</claveAccesoConsultada><numeroComprobantes>1</numeroComprobantes>
<autorizaciones>${autorizaciones}</autorizaciones></RespuestaAutorizacionComprobante>
</ns2:autorizacionComprobanteResponse></soap:Body></soap:Envelope>`;
}

const escaped = factura.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const autorizado = (comprobante: string) =>
  `<autorizacion><estado>AUTORIZADO</estado><numeroAutorizacion>${CLAVE}</numeroAutorizacion>` +
  `<fechaAutorizacion>2026-01-01T10:00:00-05:00</fechaAutorizacion><ambiente>PRODUCCIÓN</ambiente>` +
  `<comprobante>${comprobante}</comprobante><mensajes/></autorizacion>`;

describe('sri-autorizacion-xml', () => {
  it('arma el sobre SOAP con la clave', () => {
    expect(buildAutorizacionEnvelope(CLAVE)).toContain(`<claveAccesoComprobante>${CLAVE}</claveAccesoComprobante>`);
  });

  it('extrae el comprobante escapado con entidades y lo deja legible por el importador', async () => {
    const r = parseAutorizacionResponse(soapResponse(autorizado(escaped)), CLAVE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.xml).toContain('<estado>AUTORIZADO</estado>');
    expect(r.xml).toContain('PROVEEDOR &amp; CIA');
    const parsed = await parseXmlComprobante(r.xml);
    expect(parsed.claveAcceso).toBe(CLAVE);
    expect(parsed.rucEmisor).toBe('1790012345001');
  });

  it('acepta el comprobante en CDATA', () => {
    const r = parseAutorizacionResponse(soapResponse(autorizado(`<![CDATA[${factura}]]>`)), CLAVE);
    expect(r.ok).toBe(true);
  });

  it('elige la autorización AUTORIZADO entre varias', () => {
    const rechazada = '<autorizacion><estado>NO AUTORIZADO</estado><comprobante></comprobante></autorizacion>';
    const r = parseAutorizacionResponse(soapResponse(rechazada + autorizado(escaped)), CLAVE);
    expect(r.ok).toBe(true);
  });

  it('informa no autorizado y respuesta vacía', () => {
    const no = parseAutorizacionResponse(
      soapResponse('<autorizacion><estado>NO AUTORIZADO</estado></autorizacion>'),
      CLAVE,
    );
    expect(no).toMatchObject({ ok: false, reason: 'no_autorizado' });
    expect(parseAutorizacionResponse(soapResponse(''), CLAVE)).toMatchObject({ ok: false, reason: 'sin_respuesta' });
  });

  it('usa el endpoint de producción según la clave', async () => {
    const fetchImpl = vi.fn(async () => new Response(soapResponse(autorizado(escaped)), { status: 200 }));
    const r = await fetchAutorizacionXml(CLAVE, { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(r.ok).toBe(true);
    expect((fetchImpl.mock.calls[0] as unknown[])[0]).toContain('https://cel.sri.gob.ec/');
  });

  it('corta si las primeras consultas fallan por red', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNRESET');
    });
    const claves = Array.from({ length: 20 }, () => CLAVE);
    const { unreachable, results } = await fetchAutorizacionXmls(claves, {
      concurrency: 1,
      retries: 1,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(unreachable).toBe(true);
    expect(results.length).toBe(3);
  });
});

describe('identificacionCorrespondeARuc', async () => {
  const { identificacionCorrespondeARuc } = await import('@/services/scraping/local-connector');
  it('acepta RUC exacto y cédula de persona natural', () => {
    expect(identificacionCorrespondeARuc('0704439892001', '0704439892001')).toBe(true);
    expect(identificacionCorrespondeARuc('0704439892', '0704439892001')).toBe(true);
  });
  it('rechaza otra identificación o RUC de sociedad truncado', () => {
    expect(identificacionCorrespondeARuc('0704439893', '0704439892001')).toBe(false);
    expect(identificacionCorrespondeARuc('', '0704439892001')).toBe(false);
    expect(identificacionCorrespondeARuc('1790012345', '1790012345002')).toBe(false);
  });
});

describe('parseTxtListadoClaves', async () => {
  const { parseTxtListadoClaves } = await import('@/services/scraping/sri-playwright-scraper');
  it('lee la columna CLAVE_ACCESO del TXT del portal sin duplicados', () => {
    const header = 'RUC_EMISOR\tRAZON_SOCIAL_EMISOR\tTIPO_COMPROBANTE\tSERIE_COMPROBANTE\tCLAVE_ACCESO\tFECHA_AUTORIZACION';
    const fila = (c: string) => `1790012345001\tPROVEEDOR\tFactura\t001-001-000000001\t${c}\t01/11/2026`;
    const otra = CLAVE.replace(/1$/, '2');
    const txt = [header, fila(CLAVE), fila(otra), fila(CLAVE), ''].join('\r\n');
    expect(parseTxtListadoClaves(txt)).toEqual([CLAVE, otra]);
    expect(parseTxtListadoClaves('')).toEqual([]);
  });
});
