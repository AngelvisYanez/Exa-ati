import { NextResponse } from 'next/server';
import { requireTenantId, verifyAuth } from '@/services/sri-api/auth-helper';
import { forbiddenResponse, requireModule } from '@/services/sri-api/rbac';
import { sendInvoiceEmail } from '@/services/sri-api/ecommerce';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await verifyAuth(req);
    await requireModule(user, 'ecommerce');
    const { id } = await params;

    const success = await sendInvoiceEmail(id, requireTenantId(user));

    if (!success) {
      return NextResponse.json(
        { success: false, message: 'No se pudo enviar el email. Verifica la configuración SMTP o Resend.' },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, message: 'Email enviado correctamente' });
  } catch (error: any) {
    if (error.message?.includes('Acceso denegado')) return forbiddenResponse(error.message);
    console.error('[Send Email Error]', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Error al enviar email' },
      { status: error.message?.startsWith('No autorizado') ? 401 : 500 }
    );
  }
}
