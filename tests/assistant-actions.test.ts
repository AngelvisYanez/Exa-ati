import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/chat/route';
import { AssistantError, getAssistantAccess, type AssistantAccess } from '@/services/sri-api/assistant-access';
import { assistantToolDefinitions } from '@/services/sri-api/assistant-catalog';
import { executeAssistantAction, prepareAssistantAction, validateAssistantAction } from '@/services/sri-api/assistant-execution';
import { claimProposal, createProposal, readProposal } from '@/services/sri-api/assistant-proposals';
import { generateChatResponse } from '@/services/sri-api/llm-client';
import { FALLBACK_PLANS } from '@/lib/plans';
import { parseSequence } from '@/services/sri-api/assistant-engine';

vi.mock('@/services/sri-api/assistant-access', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/sri-api/assistant-access')>(),
  getAssistantAccess: vi.fn(),
}));
vi.mock('@/services/sri-api/assistant-execution', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/services/sri-api/assistant-execution')>(),
  executeAssistantAction: vi.fn(),
  prepareAssistantAction: vi.fn(),
}));
vi.mock('@/services/sri-api/assistant-proposals', () => ({
  auditAssistantAction: vi.fn(), claimProposal: vi.fn(), createProposal: vi.fn(), readProposal: vi.fn(),
}));
vi.mock('@/services/sri-api/llm-client', () => ({
  resolveLlmForTenant: vi.fn().mockResolvedValue({ provider: 'gemini' }), generateChatResponse: vi.fn(),
}));

const proposalId = '88888888-8888-4888-8888-888888888888';
const documentKey = '1'.repeat(49);
const fixture: AssistantAccess = {
  userId: 'fixture-user', email: 'fixture@example.test', tenantId: 'fixture-tenant',
  company: 'Empresa de prueba', modules: new Set(FALLBACK_PLANS.emprendedor.modulos), sessionVersion: 'v1',
};
const args = { claveAcceso: documentKey };
const details = [`Clave ${documentKey}`];

function request(body: object) {
  return new Request('http://localhost/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

describe('permisos del catálogo del asistente', () => {
  it('adapta las herramientas a los tres planes y a un rol restringido', () => {
    const tools = (modules: readonly string[]) => assistantToolDefinitions({ ...fixture, modules: new Set(modules) }).map(({ name }) => name);
    expect(tools(FALLBACK_PLANS.emprendedor.modulos)).toContain('emitir_factura');
    expect(tools(FALLBACK_PLANS.emprendedor.modulos)).not.toContain('guardar_ats');
    expect(tools(FALLBACK_PLANS.contador.modulos)).toContain('guardar_ats');
    expect(tools(FALLBACK_PLANS.contador.modulos)).not.toContain('generar_roles_nomina');
    expect(tools(FALLBACK_PLANS.despacho.modulos)).toContain('generar_roles_nomina');
    expect(tools(['chat'])).toEqual([]);
  });

  it('limita CxC y CxP de forma independiente con un plan personalizado', () => {
    const access = { ...fixture, modules: new Set(['chat', 'cuentas-por-pagar']) };
    expect(() => validateAssistantAction(access, 'consultar_cuentas', { tipoCuenta: 'COBRAR' })).toThrow('Tu rol o plan');
    expect(validateAssistantAction(access, 'consultar_cuentas', { tipoCuenta: 'PAGAR' }).href).toBe('/cuentas-por-pagar');
    const aging = assistantToolDefinitions(access).find(({ name }) => name === 'consultar_vencimientos');
    expect(aging?.parameters).toMatchObject({ properties: { tipoCuenta: { enum: ['PAGAR'] } } });
  });

  it('rechaza credenciales, empresa y confirmación proporcionadas dentro de los argumentos del modelo', () => {
    expect(() => validateAssistantAction(fixture, 'extraer_documentos_sri', {
      fechaDesde: '2026-01-01', fechaHasta: '2026-01-31', sriPassword: 'fixture', ruc: '1234567890123', confirm: true,
    })).toThrow('Revisa los datos');
  });

  it('valida todos los pasos del proceso antes de empezar y bloquea repeticiones', () => {
    const categorizar = { accion: 'crear_categoria', datos: '{"nombre":"Mayorista"}' };
    expect(() => parseSequence(fixture, { pasos: [categorizar, categorizar] })).toThrow('paso repetido');
    expect(() => parseSequence(fixture, { pasos: [categorizar, { accion: 'guardar_ats', datos: '{"periodo":"2026-01"}' }] })).toThrow('Tu rol o plan');
  });
});

describe('confirmaciones del asistente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAssistantAccess).mockResolvedValue(fixture);
    vi.mocked(createProposal).mockResolvedValue({ id: proposalId, expiresAt: '2026-12-13T12:00:00Z' });
    vi.mocked(readProposal).mockResolvedValue({ name: 'reenviar_comprobante_sri', args: { args, details, sessionVersion: 'v1' }, ruc: '' });
    vi.mocked(prepareAssistantAction).mockResolvedValue({ ...validateAssistantAction(fixture, 'reenviar_comprobante_sri', args), issuer: null, details, payload: args });
    vi.mocked(executeAssistantAction).mockResolvedValue({ text: 'Reenvío confirmado.', href: '/emitir' });
    vi.mocked(claimProposal).mockResolvedValue(undefined);
  });

  it('genera una propuesta y devuelve solo los datos para revisión', async () => {
    vi.mocked(generateChatResponse).mockResolvedValue({ provider: 'gemini', model: 'fixture', text: '', toolCall: { name: 'reenviar_comprobante_sri', args } });
    const res = await POST(request({ message: 'Reenvía mi comprobante' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ proposal: { id: proposalId, company: fixture.company, details } });
    expect(executeAssistantAction).not.toHaveBeenCalled();
  });

  it('puede consultar un registro y preparar el cambio solicitado en el mismo turno', async () => {
    const search = validateAssistantAction(fixture, 'listar_documentos', {});
    vi.mocked(prepareAssistantAction).mockResolvedValueOnce({ ...search, issuer: null, details: [], payload: {} });
    vi.mocked(executeAssistantAction).mockResolvedValueOnce({ text: 'Resultado', href: '/documentos', data: { data: [{ claveAcceso: documentKey }] } });
    vi.mocked(generateChatResponse)
      .mockResolvedValueOnce({ provider: 'gemini', model: 'fixture', text: '', toolCall: { name: 'listar_documentos', args: {} } })
      .mockResolvedValueOnce({ provider: 'gemini', model: 'fixture', text: '', toolCall: { name: 'reenviar_comprobante_sri', args } });
    const res = await POST(request({ message: 'Reenvía el comprobante que acabo de emitir' }));
    expect(await res.json()).toMatchObject({ proposal: { id: proposalId } });
    expect(executeAssistantAction).toHaveBeenCalledTimes(1);
    expect(claimProposal).not.toHaveBeenCalled();
  });

  it('ejecuta una consulta elegida en el panel sin invocar al proveedor de IA', async () => {
    const search = validateAssistantAction(fixture, 'listar_productos', {});
    vi.mocked(prepareAssistantAction).mockResolvedValueOnce({ ...search, issuer: null, details: [], payload: {} });
    vi.mocked(executeAssistantAction).mockResolvedValueOnce({ text: 'Consulta completada', href: '/inventario', data: { data: [{ id: 'internal', nombre: 'Caja', stock: 4 }] } });
    const res = await POST(request({ action: { name: 'listar_productos', args: {} } }));
    expect(await res.json()).toMatchObject({ results: [{ status: 'result', table: { headers: ['Nombre', 'Stock'], rows: [['Caja', '4']] } }] });
    expect(generateChatResponse).not.toHaveBeenCalled();
  });

  it('prepara una confirmación nueva para el segundo cambio sin ejecutarlo', async () => {
    const following = [{ name: 'crear_categoria', args: { nombre: 'Mayorista' } }];
    const next = validateAssistantAction(fixture, following[0].name, following[0].args);
    vi.mocked(readProposal).mockResolvedValueOnce({ name: 'reenviar_comprobante_sri', args: { args, details, sessionVersion: 'v1', following }, ruc: '' });
    vi.mocked(prepareAssistantAction).mockResolvedValueOnce({ ...validateAssistantAction(fixture, 'reenviar_comprobante_sri', args), issuer: null, details, payload: args });
    vi.mocked(prepareAssistantAction).mockResolvedValueOnce({ ...next, issuer: null, details: ['nombre: Mayorista'], payload: next.args });
    const res = await POST(request({ decision: 'confirm', proposalId }));
    expect(await res.json()).toMatchObject({ confirmed: true, results: [{ status: 'completed' }], proposal: { title: 'Crear una categoría de inventario', position: 2, total: 2 } });
    expect(executeAssistantAction).toHaveBeenCalledTimes(1);
  });

  it('ejecuta una sola vez si el mismo identificador se confirma en paralelo', async () => {
    vi.mocked(claimProposal).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new AssistantError(409, 'Ya atendida'));
    const results = await Promise.all([POST(request({ decision: 'confirm', proposalId })), POST(request({ decision: 'confirm', proposalId }))]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(executeAssistantAction).toHaveBeenCalledTimes(1);
  });

  it('bloquea la operación cuando cambió la empresa o el permiso', async () => {
    vi.mocked(getAssistantAccess).mockResolvedValueOnce({ ...fixture, sessionVersion: 'v2' });
    expect((await POST(request({ decision: 'confirm', proposalId }))).status).toBe(409);
    vi.mocked(prepareAssistantAction).mockRejectedValueOnce(new AssistantError(403, 'Tu rol o plan no permite esta operación.'));
    expect((await POST(request({ decision: 'confirm', proposalId }))).status).toBe(403);
    expect(claimProposal).not.toHaveBeenCalled();
    expect(executeAssistantAction).not.toHaveBeenCalled();
  });

  it('rechaza los argumentos de confirmación heredados y cancela sin ejecutar', async () => {
    expect((await POST(request({ message: 'sí', confirmTool: 'reenviar_comprobante_sri', toolArgs: args }))).status).toBe(400);
    expect((await POST(request({ decision: 'cancel', proposalId }))).status).toBe(200);
    expect(claimProposal).toHaveBeenCalledWith(fixture, proposalId, 'cancelled');
    expect(executeAssistantAction).not.toHaveBeenCalled();
  });
});
