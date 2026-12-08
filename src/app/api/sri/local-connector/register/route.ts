import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/services/sri-api/db';
import { parseBody } from '@/lib/schemas/parse-body';
import { rateLimit, clientKey } from '@/lib/rate-limit';
import { issueConnectorKey } from '@/services/scraping/local-connector';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const registerConnectorSchema = z.object({
  email: z.string().trim().min(1, 'Correo o RUC es obligatorio').max(255),
  password: z.string().min(1, 'Contraseña es obligatoria').max(128),
});

/**
 * El cliente del conector inicia sesión con su cuenta EXA-ATI (correo o RUC + contraseña).
 * Si es válida y tiene empresa, se emite automáticamente la key del conector.
 */
export async function POST(req: Request) {
  const limited = rateLimit(clientKey(req, 'connector-register'), { limit: 8, windowMs: 60_000 });
  if (!limited.ok) {
    return NextResponse.json(
      { error: 'Demasiados intentos. Intenta más tarde.' },
      { status: 429, headers: { 'Retry-After': String(limited.retryAfterSec) } },
    );
  }

  try {
    const parsed = await parseBody(req, registerConnectorSchema);
    if ('error' in parsed) return parsed.error;
    const { email, password } = parsed.data;

    const users = await db.queryAll<{
      id: string;
      email: string;
      password_hash: string;
      rol: string;
      tenant_id: string | null;
      activo: boolean;
    }>(
      `SELECT u.id, u.email, u.password_hash, u.rol, u.tenant_id, u.activo
       FROM usuarios u
       WHERE u.email = $1 OR u.ruc = $2 OR (u.rol = 'ADMIN' AND EXISTS (
         SELECT 1 FROM emisores e
         WHERE e.tenant_id = u.tenant_id AND e.ruc = $2 AND e.activo = true
       ))
       ORDER BY CASE WHEN u.email = $3 THEN 1 ELSE 0 END DESC, u.rol ASC`,
      [email, email, email],
    );

    let user: (typeof users)[number] | null = null;
    for (const candidate of users) {
      if (!candidate.activo) continue;
      if (await bcrypt.compare(password, candidate.password_hash)) {
        user = candidate;
        break;
      }
    }

    if (!user) {
      return NextResponse.json({ error: 'Credenciales inválidas' }, { status: 401 });
    }
    if (!user.tenant_id) {
      return NextResponse.json(
        { error: 'Tu usuario no tiene empresa asignada. Contacta al administrador.' },
        { status: 403 },
      );
    }

    const connectorKey = await issueConnectorKey(user.tenant_id, user.id);
    return NextResponse.json({
      connectorKey,
      tenantId: user.tenant_id,
      email: user.email,
      message: 'Conector autorizado. Guarda esta sesión en el equipo; no compartas la clave.',
    });
  } catch (error: unknown) {
    console.error('[SRI connector register]', error);
    return NextResponse.json({ error: 'No se pudo registrar el conector' }, { status: 500 });
  }
}
