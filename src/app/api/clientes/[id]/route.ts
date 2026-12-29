import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { verifyAuth, requireTenantId } from '@/services/sri-api/auth-helper';
import { db } from '@/services/sri-api/db';
import { rucPerteneceATenant } from '@/services/sri-api/user-resolver';

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(req);
    if (user.rol !== 'ADMIN' && user.rol !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'No autorizado' }, { status: 403 });
    }

    const tenantId = requireTenantId(user);
    const { id } = await params;
    const { email, password, nombre, ruc, activo, rol } = await req.json();

    // Validar que el cliente exista y pertenezca al mismo tenant
    const cliente = await db.queryOne<{ id: string; tenant_id: string; ruc: string | null }>(
      'SELECT id, tenant_id, ruc FROM usuarios WHERE id = $1 AND rol != \'SUPERADMIN\'',
      [id]
    );

    if (!cliente) {
      return NextResponse.json({ message: 'Cliente no encontrado' }, { status: 404 });
    }

    if (cliente.tenant_id !== tenantId && user.rol !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'No tienes permisos sobre este cliente' }, { status: 403 });
    }

    if (ruc && ruc !== cliente.ruc && !(await rucPerteneceATenant(ruc, cliente.tenant_id))) {
      return NextResponse.json({ message: `El RUC ${ruc} no pertenece a esta empresa.` }, { status: 400 });
    }

    const updates: Record<string, any> = {};

    if (email !== undefined) {
      // Verificar si el email ya existe para otro usuario
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM usuarios WHERE email = $1 AND id != $2',
        [email, id]
      );
      if (existing) {
        return NextResponse.json({ message: 'Este correo ya está en uso' }, { status: 409 });
      }
      updates.email = email;
    }

    if (nombre !== undefined) updates.nombre = nombre;
    if (ruc !== undefined) updates.ruc = ruc || null;
    if (activo !== undefined) updates.activo = Boolean(activo);
    if (rol !== undefined && (rol === 'USER' || rol === 'ADMIN')) updates.rol = rol;

    if (password) {
      updates.password_hash = await bcrypt.hash(password, 12);
    }

    if (Object.keys(updates).length > 0) {
      updates.updated_at = new Date();
      await db.update('usuarios', updates, 'id = $1', [id]);
    }

    return NextResponse.json({
      success: true,
      message: 'Cliente actualizado correctamente',
    });
  } catch (error: any) {
    console.error('[Put Cliente Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error al actualizar cliente' },
      { status: error.message?.startsWith('No autorizado') ? 401 : error.message?.startsWith('Acceso denegado') ? 403 : 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await verifyAuth(req);
    if (user.rol !== 'ADMIN' && user.rol !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'No autorizado' }, { status: 403 });
    }

    const tenantId = requireTenantId(user);
    const { id } = await params;

    // Validar que el cliente exista y pertenezca al mismo tenant
    const cliente = await db.queryOne<{ id: string; tenant_id: string; rol: string }>(
      'SELECT id, tenant_id, rol FROM usuarios WHERE id = $1 AND rol != \'SUPERADMIN\'',
      [id]
    );

    if (!cliente) {
      return NextResponse.json({ message: 'Cliente no encontrado' }, { status: 404 });
    }

    if (cliente.tenant_id !== tenantId && user.rol !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'No tienes permisos sobre este cliente' }, { status: 403 });
    }

    if (cliente.id === user.sub) {
      return NextResponse.json({ message: 'No puedes eliminarte a ti mismo' }, { status: 400 });
    }
    if (cliente.rol === 'ADMIN' && user.rol !== 'SUPERADMIN') {
      return NextResponse.json({ message: 'No puedes eliminar otros administradores' }, { status: 403 });
    }

    // Eliminar físicamente el usuario
    await db.query('DELETE FROM usuarios WHERE id = $1', [id]);

    return NextResponse.json({
      success: true,
      message: 'Cliente eliminado correctamente',
    });
  } catch (error: any) {
    console.error('[Delete Cliente Error]', error);
    return NextResponse.json(
      { message: error.message || 'Error al eliminar cliente' },
      { status: error.message?.startsWith('No autorizado') ? 401 : error.message?.startsWith('Acceso denegado') ? 403 : 500 }
    );
  }
}
