import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ save: vi.fn(), query: vi.fn() }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: async () => ({ tenantId: 't', planCodigo: 'x' }) }));
vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: async () => '1790000000001' }));
vi.mock('@/services/sri-api/db', () => ({ db: { queryAll: async () => [], queryOne: async () => null, query: mocks.query } }));
vi.mock('@/services/sri-api/sync-service', () => ({ sincronizarConSri: async () => null }));
vi.mock('@/services/control-tributario/services/mensual.service', () => ({ recalcularPeriodoDesdeComprobantes: async () => null }));
vi.mock('@/services/sri-api/comprobante-importer', () => ({ saveAutorizadoXml: mocks.save }));
import { POST } from '@/app/api/sri/comprobantes/import/route';

const nota = (clave: string) => `<notaCredito><infoTributaria><claveAcceso>${clave}</claveAcceso><ruc>0990000000001</ruc><razonSocial>P</razonSocial><secuencial>1</secuencial><estab>001</estab><ptoEmi>001</ptoEmi></infoTributaria><infoNotaCredito><fechaEmision>26/12/2026</fechaEmision><identificacionComprador>1790000000001</identificacionComprador><razonSocialComprador>C</razonSocialComprador><totalSinImpuestos>10</totalSinImpuestos><valorModificacion>11.5</valorModificacion></infoNotaCredito></notaCredito>`;
const importar = async (xml: string) => (await POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ xmls: [xml] }) }))).json();
beforeEach(() => { mocks.save.mockReset(); mocks.query.mockReset(); });

it('guarda el XML interno y el valor de la nota de crédito', async () => {
  const xml = nota('1'.repeat(49));
  expect(await importar(`<autorizacion><comprobante><![CDATA[${xml}]]></comprobante></autorizacion>`)).toMatchObject({ importedCount: 1, imported: [{ importeTotal: 11.5 }] });
  const id = mocks.query.mock.calls[0][1][0];
  expect(mocks.save).toHaveBeenCalledWith(id, '0990000000001', '1'.repeat(49), expect.any(Date), xml);
});
it('no usa como ruta una clave que no sea numérica, y un fallo al guardar no anula la importación', async () => {
  await importar(nota('../../fuera'));
  expect(mocks.save).not.toHaveBeenCalled();
  mocks.save.mockRejectedValue(new Error('disco lleno'));
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  expect(await importar(nota('1'.repeat(49)))).toMatchObject({ importedCount: 1, errorsCount: 0 });
});
