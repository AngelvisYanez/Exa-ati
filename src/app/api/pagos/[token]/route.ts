import { clientKey, rateLimit } from '@/lib/rate-limit';
import { CatalogoInvalido } from '@/services/sri-api/catalogo-productos';
import { iniciarPago } from '@/services/sri-api/links-cobro';

/**
 * Público: el cliente pulsa «Pagar» y pasa a BENDO. Solo POST, porque las vistas previas
 * de WhatsApp o del correo abren el link con GET y abrirían páginas de pago.
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const volver = (resultado: string) => new Response(null, { status: 303, headers: { Location: `/pagar/${encodeURIComponent(token)}?resultado=${resultado}` } });
  if (!rateLimit(clientKey(req, 'pagar'), { limit: 10, windowMs: 60_000 }).ok || !rateLimit(`pagar:${token}`, { limit: 10, windowMs: 60_000 }).ok) return volver('espera');
  try {
    return new Response(null, { status: 303, headers: { Location: await iniciarPago(token) } });
  } catch (error) {
    if (!(error instanceof CatalogoInvalido)) console.error('[Link de cobro] iniciar', error instanceof Error ? error.message : error);
    return volver(error instanceof CatalogoInvalido && error.status === 429 ? 'espera' : 'error');
  }
}
