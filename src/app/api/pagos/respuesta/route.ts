import { recibirRespuesta } from '@/services/sri-api/links-cobro';

/** Público: PayPhone devuelve aquí al cliente. El pago se confirma por servidor; los datos de la URL no bastan. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = await recibirRespuesta(Number(searchParams.get('id')), searchParams.get('clientTransactionId') ?? '').catch((error: unknown) => {
    console.error('[Link de cobro] respuesta', error instanceof Error ? error.message : error);
    return null;
  });
  return new Response(null, { status: 303, headers: { Location: token ? `/pagar/${token}?resultado=listo` : '/pagar/desconocido' } });
}
