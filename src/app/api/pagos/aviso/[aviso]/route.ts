import { NextResponse } from 'next/server';
import { parseBendoWebhook } from '@/services/billing/bendo';
import { recibirAviso } from '@/services/sri-api/links-cobro';

/**
 * Público: aviso de BENDO (webhook V4) sobre un link de cobro. La dirección es secreta y única por
 * pago, y el contenido solo dice cuándo mirar: el pago se confirma consultando a BENDO.
 * Con un código distinto de 200, BENDO vuelve a intentarlo.
 */
export async function POST(req: Request, { params }: { params: Promise<{ aviso: string }> }) {
  try {
    const resultado = await recibirAviso((await params).aviso);
    if (!resultado) return NextResponse.json({ message: 'Pago no encontrado.' }, { status: 404 });
    const cuerpo: unknown = await req.json().catch(() => null);
    const evento = cuerpo && typeof cuerpo === 'object' ? parseBendoWebhook(cuerpo as Record<string, unknown>).evento : '';
    const falta = evento === 'TransactionCompleted' && !['PAGADO', 'POR_VERIFICAR', 'DESCARTADO'].includes(resultado.estado);
    return NextResponse.json({ received: true }, { status: falta ? 503 : 200 });
  } catch (error) {
    console.error('[Link de cobro] aviso', error instanceof Error ? error.message : error);
    return NextResponse.json({ message: 'No se pudo procesar el aviso.' }, { status: 500 });
  }
}
