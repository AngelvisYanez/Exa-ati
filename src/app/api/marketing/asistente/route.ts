import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { listPlansFromDb } from '@/services/sri-api/plans-service';
import { generateChatResponse, resolveLlmForTenant } from '@/services/sri-api/llm-client';

const input = z.object({ message: z.string().trim().min(1).max(1000) });

export async function POST(request: Request) {
  const limit = rateLimit(clientKey(request, 'public-assistant'), { limit: 10, windowMs: 60_000 });
  if (!limit.ok) return NextResponse.json({ message: 'Espera un momento antes de enviar otra consulta.' }, {
    status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) },
  });
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ message: 'Escribe una consulta de hasta 1000 caracteres.' }, { status: 400 });

  const message = parsed.data.message;
  const plans = (await listPlansFromDb().catch(() => [])).filter((plan) => plan.activo && plan.precioMensual > 0);
  const prices = plans.map((plan) => ({ nombre: plan.nombre, mensual: plan.precioMensual, anual: plan.precioAnual, moneda: plan.moneda, empresas: plan.maxEmpresas, modulos: plan.modulos.filter((code) => !code.startsWith('admin.')) }));
  if (/\b(precio|precios|plan|planes|cuesta|cu[aá]nto|mensual|anual)\b/i.test(message)) {
    const lines = prices.map((plan) => `${plan.nombre}: ${plan.moneda} ${plan.mensual}/mes${plan.anual == null ? '' : ` o ${plan.moneda} ${plan.anual}/año`} · hasta ${plan.empresas} ${plan.empresas === 1 ? 'empresa' : 'empresas'}.`);
    return NextResponse.json({ text: lines.length ? `Planes publicados: ${prices.map(({ nombre }) => nombre).join(', ')}. Compara el costo y el cupo por plan.` : 'Consulta el catálogo publicado para ver las opciones vigentes.', href: '/precios', results: prices.map((plan) => ({
      title: plan.nombre, status: 'result',
      metrics: [{ label: 'Mensual', value: `${plan.moneda} ${plan.mensual}` }, ...(plan.anual != null ? [{ label: 'Anual', value: `${plan.moneda} ${plan.anual}` }] : []), { label: 'Cupo de empresas', value: String(plan.empresas) }],
      links: [{ href: '/precios', label: 'Comparar planes' }],
    })) });
  }
  if (/\b(iniciar sesi[oó]n|entrar|mi cuenta|acceder)\b/i.test(message)) {
    return NextResponse.json({ text: 'Inicia sesión para abrir el dashboard y usar el asistente de tu empresa.', href: '/iniciar-sesion' });
  }
  if (/\b(registr|crear cuenta|empezar|contratar)/i.test(message)) {
    return NextResponse.json({ text: 'Crea tu cuenta y elige un plan. Puedes revisar las opciones de pago durante la activación.', href: '/registro' });
  }

  try {
    const llm = await resolveLlmForTenant();
    if (llm.provider) {
      const reply = await generateChatResponse({
        history: [],
        disableTools: true,
        systemPrompt: `Eres la guía pública de EXA-ATI. Contesta en español y en dos o tres frases sobre producto, registro, acceso y planes. EXA-ATI ofrece facturación electrónica, documentos SRI, inventario, POS, cartera y módulos contables según el plan. Para disponibilidad usa el catálogo adjunto: ${JSON.stringify(prices)}. Nunca pidas ni repitas información privada, contraseñas u OTP. Las consultas sobre datos u operaciones de una empresa requieren iniciar sesión. Evita asesoramiento tributario y cualquier afirmación fuera del catálogo.`,
        userMessage: message,
      });
      return NextResponse.json({ text: reply.text, href: '/precios' });
    }
  } catch {
    // La guía comercial sigue disponible cuando el proveedor de IA falla.
  }
  return NextResponse.json({ text: 'EXA-ATI reúne facturación electrónica, inventario, cobros, documentos SRI y módulos contables según el plan. Puedes comparar los módulos publicados y elegir la opción para tu empresa.', href: '/precios' });
}
