import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { db } from '@/services/sri-api/db';
import { POST } from '@/app/api/nomina/formulario-107/route';
import { generateF107Pdf } from '@/services/nomina/f107-generator';

vi.mock('@/services/sri-api/db', () => ({ db: { queryOne: vi.fn(), queryAll: vi.fn() } }));
vi.mock('@/services/sri-api/auth-helper', () => ({ verifyAuth: vi.fn().mockResolvedValue({ tenantId: 'qa' }), requireTenantId: () => 'qa' }));
vi.mock('@/services/sri-api/rbac', () => ({ requireModule: vi.fn() }));
vi.mock('@/services/sri-api/user-resolver', () => ({ getUserRuc: vi.fn().mockResolvedValue('1234567890001') }));
vi.mock('@/services/nomina/f107-generator', () => ({ generateF107Pdf: vi.fn().mockResolvedValue(new Uint8Array([48])), generateF107Xml: vi.fn() }));

function request() {
  return new NextRequest('http://localhost/api/nomina/formulario-107', {
    method: 'POST', body: JSON.stringify({ anioFiscal: 2025, cedula: '1234567890', format: 'pdf' }),
  });
}

describe('Formulario 107 con datos de nómina', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(db.queryOne).mockResolvedValueOnce({ ruc: '1234567890001', razon_social: 'Empresa QA' })
      .mockResolvedValueOnce({ nombres: 'Nombre real', apellidos: 'Apellido real' });
  });

  it('rechaza un año sin planillas en vez de generar un formulario con cifras de ejemplo', async () => {
    vi.mocked(db.queryAll).mockResolvedValue([]);
    expect((await POST(request())).status).toBe(422);
    expect(generateF107Pdf).not.toHaveBeenCalled();
  });

  it('genera el documento con el maestro de empleados y los importes registrados', async () => {
    vi.mocked(db.queryAll).mockResolvedValue([{ sueldo: '100', aporte_individual: '10' }, { sueldo: '200', aporte_individual: '20' }]);
    expect((await POST(request())).status).toBe(200);
    expect(generateF107Pdf).toHaveBeenCalledWith(expect.objectContaining({
      empleado: expect.objectContaining({ nombres: 'Nombre real', apellidos: 'Apellido real' }),
      sueldosSalarios301: 300, aporteIess351: 30,
    }));
  });
});
