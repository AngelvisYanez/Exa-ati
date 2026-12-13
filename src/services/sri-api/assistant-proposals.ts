import { randomUUID } from 'node:crypto';
import { db } from './db';
import { AssistantError, type AssistantAccess } from './assistant-access';

type ProposalRow = { action_name: string; payload: string; ruc: string };

export async function createProposal(access: AssistantAccess, name: string, args: unknown, ruc: string) {
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 10 * 60_000);
  await db.query('DELETE FROM assistant_proposals WHERE expires_at <= $1', [new Date()]);
  await db.query(
    `INSERT INTO assistant_proposals (id, user_id, tenant_id, ruc, action_name, payload, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, access.userId, access.tenantId, ruc, name, JSON.stringify(args), expiresAt],
  );
  return { id, expiresAt: expiresAt.toISOString() };
}

export async function readProposal(access: AssistantAccess, id: string) {
  const row = await db.queryOne<ProposalRow>(
    `SELECT action_name, payload, ruc FROM assistant_proposals
     WHERE id = $1 AND user_id = $2 AND tenant_id = $3 AND state = 'pending' AND expires_at > $4`,
    [id, access.userId, access.tenantId, new Date()],
  );
  if (!row) throw new AssistantError(409, 'La propuesta venció o ya fue atendida. Consulta el módulo antes de solicitarla otra vez.');
  return { name: row.action_name, args: JSON.parse(row.payload) as unknown, ruc: row.ruc };
}

export async function claimProposal(access: AssistantAccess, id: string, state: 'claimed' | 'cancelled') {
  const result = await db.query(
    `UPDATE assistant_proposals SET state = $1, payload = ''
     WHERE id = $2 AND user_id = $3 AND tenant_id = $4 AND state = 'pending' AND expires_at > $5`,
    [state, id, access.userId, access.tenantId, new Date()],
  );
  if (result.rowCount !== 1) throw new AssistantError(409, 'La propuesta venció o ya fue atendida. Consulta el módulo antes de repetir la operación.');
}

export async function auditAssistantAction(access: AssistantAccess, name: string, id: string, result: string) {
  try {
    await db.query(
      `INSERT INTO auditoria (usuario_email, tenant_id, accion, recurso, descripcion, exitoso)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [access.email, access.tenantId, 'ASISTENTE_IA', name, `${id}: ${result}`, result === 'completada'],
    );
  } catch {
    console.error('[asistente] No se pudo registrar la auditoría', { id, name });
  }
}
