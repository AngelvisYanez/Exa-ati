import { describe, expect, it } from 'vitest';
import { illustrateResult } from '@/services/sri-api/assistant-results';

describe('Presentación de resultados del asistente', () => {
  it('usa únicamente cifras reales y nunca grafica errores o estados vacíos', () => {
    const aging = illustrateResult({ title: 'Cartera', name: 'consultar_vencimientos', kind: 'read', data: { total: 125, buckets: [{ key: '0-30', label: '0 a 30 días', monto: 125, cuentas: 1 }] } });
    expect(aging.chart).toMatchObject([{ label: '0 a 30 días', value: 125 }]);
    expect(aging.table?.total).toBeUndefined();
    expect(illustrateResult({ title: 'Inventario', name: 'listar_productos', kind: 'read', data: { data: [] } })).toMatchObject({ status: 'empty' });
  });

  it('distingue la cola del resultado final y ofrece progreso con permiso', () => {
    const info = { title: 'Descarga SRI', name: 'extraer_documentos_sri', kind: 'write', jobId: '54' } as const;
    expect(illustrateResult(info)).toMatchObject({ status: 'queued', metrics: [{ label: 'Trabajo SRI', value: '54' }] });
    expect(illustrateResult(info).actions).toBeUndefined();
    expect(illustrateResult({ ...info, allowedActions: ['consultar_estado_descarga'] }).actions?.[0]).toMatchObject({ args: { jobId: 54 } });
  });
});
