import { NextResponse } from 'next/server';
import { z } from 'zod';
import { clientKey, rateLimit } from '@/lib/rate-limit';
import { PLANES_ATI, PLAN_UNICO, precioUsd, trialRegistrationHref } from '@/lib/plan-unico';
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
  const oferta = PLANES_ATI.map((plan) => `${plan.nombre}: ${precioUsd(plan.mensualCentavos)} al mes o ${precioUsd(plan.anualCentavos)} al año, más IVA. ${plan.documentos} documentos emitidos y ${plan.whatsapp} notificaciones WhatsApp al mes (hasta ${plan.whatsappDiario} al día).`).join(" ");
  if (/\b(precio|precios|plan|planes|cuesta|cu[aá]nto|mensual|anual)\b/i.test(message)) {
    return NextResponse.json({ text: oferta, href: '/precios' });
  }
  if (/\b(iniciar sesi[oó]n|entrar|mi cuenta|acceder)\b/i.test(message)) {
    return NextResponse.json({ text: 'Inicia sesión para abrir el dashboard y usar el asistente de tu empresa.', href: '/iniciar-sesion' });
  }
  if (/\b(registr|crear cuenta|empezar|contratar)/i.test(message)) {
    return NextResponse.json({ text: 'Crea una cuenta para empezar la prueba gratis sin tarjeta.', href: trialRegistrationHref() });
  }

  try {
    const llm = await resolveLlmForTenant();
    if (llm.provider) {
      const reply = await generateChatResponse({
        history: [],
        disableTools: true,
        systemPrompt: `Eres la guía pública de EXA-ATI. Contesta en español y en dos o tres frases sobre producto, registro, acceso y planes. EXA ATI ofrece facturación electrónica, punto de venta, inventario, cartera, panel, asistente tributario y usuarios ilimitados. La prueba gratis dura ${PLAN_UNICO.pruebaDias} días y no pide tarjeta. Condiciones: ${oferta} Nunca pidas ni repitas información privada, contraseñas u OTP. Las consultas sobre datos u operaciones de una empresa requieren iniciar sesión. Evita asesoramiento tributario y cualquier afirmación fuera del catálogo.`,
        userMessage: message,
      });
      return NextResponse.json({ text: reply.text, href: '/precios' });
    }
  } catch {
    // La guía comercial sigue disponible cuando el proveedor de IA falla.
  }
  return NextResponse.json({ text: 'EXA ATI reúne facturación electrónica, punto de venta, inventario y cartera en tres planes.', href: '/precios' });
}
