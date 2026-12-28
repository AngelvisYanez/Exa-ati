import { NextResponse } from 'next/server';
import { resolveLlmForTenant } from '@/services/sri-api/llm-client';
import { AssistantError, getAssistantAccess } from '@/services/sri-api/assistant-access';
import { actionModule, assistantToolDefinitions, availableAssistantActions } from '@/services/sri-api/assistant-catalog';
import type { ActionInput, AssistantCapability } from '@/lib/assistant-results';

export async function GET(req: Request) {
  try {
    const access = await getAssistantAccess(req);
    const resolved = await resolveLlmForTenant(access.tenantId).catch(() => null);
    const schemas = new Map(assistantToolDefinitions(access).map(({ name, parameters }) => [name, parameters]));

    return NextResponse.json({
      success: true,
      available: !!resolved?.provider,
      provider: resolved?.provider,
      model: resolved?.model,
      source: resolved?.tenantConfig ? 'tenant' : resolved?.provider ? 'env' : 'none',
      capabilities: availableAssistantActions(access).flatMap<AssistantCapability>(([name, action]) => {
        const base: AssistantCapability = { name, kind: action.kind, label: action.label, module: action.module, href: action.href, schema: (schemas.get(name) ?? {}) as ActionInput };
        // Solo las cuentas se ofrecen por separado para cobrar y pagar; los gastos ya pertenecen a este módulo.
        if (action.module === 'cuentas-por-pagar' || actionModule(name, action, { tipoCuenta: 'PAGAR' }) !== 'cuentas-por-pagar') return [base];
        const labels = name === 'registrar_pago' ? ['Registrar un cobro', 'Registrar un pago']
          : name === 'crear_cuenta' ? ['Crear una cuenta por cobrar', 'Crear una cuenta por pagar']
          : name === 'actualizar_cuenta' ? ['Editar una cuenta por cobrar', 'Editar una cuenta por pagar']
          : name === 'consultar_vencimientos' ? ['Consultar vencimientos de cobros', 'Consultar vencimientos de pagos']
          : ['Consultar cuentas por cobrar', 'Consultar cuentas por pagar'];
        return [
          ...(access.modules.has('cuentas-por-cobrar') ? [{ ...base, label: labels[0], preset: { tipoCuenta: 'COBRAR' } }] : []),
          ...(access.modules.has('cuentas-por-pagar') ? [{ ...base, module: 'cuentas-por-pagar', href: '/cuentas-por-pagar', label: labels[1], preset: { tipoCuenta: 'PAGAR' } }] : []),
        ];
      }),
    });
  } catch (error) {
    const unauthorized = error instanceof Error && error.message.startsWith('No autorizado');
    return NextResponse.json(
      { available: false, message: error instanceof AssistantError ? error.message : 'El asistente no está disponible en este momento.' },
      { status: error instanceof AssistantError ? error.status : unauthorized ? 401 : 503 }
    );
  }
}
