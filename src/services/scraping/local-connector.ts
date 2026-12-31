import { randomBytes, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import { db } from '@/services/sri-api/db';
import { encryption } from '@/services/sri-api/encryption';
import { formatJobDateIso } from './sri-scrape-actions';
import { parseXmlComprobante, saveAutorizadoXml } from '@/services/sri-api/comprobante-importer';
import { updateComprobanteFromXml, extractFechaEmision, extractRuc, extractSecuencial, extractSerie } from './sri-utils';
import { resolveComprobanteXml } from '@/services/sri-api/comprobante-xml-resolver';
import { avisarDescargaSri } from '@/services/sri-api/whatsapp-service';
import fs from 'fs';
import os from 'os';
import path from 'path';

const CONNECTOR_KEY_PREFIX_LEN = 12;

// Presence for the single EXA-ATI server process. A stopped desktop expires after two polls.
const state = globalThis as typeof globalThis & { localSriPresence?: Map<string, number> };
const presence = state.localSriPresence ??= new Map<string, number>();
export function localPresence(tenant: string, active: boolean) {
  if (active) presence.set(tenant, Date.now() + 45000);
  else presence.delete(tenant);
}

/** True si el conector de escritorio reportó actividad reciente (≤ ~45s). */
export function isConnectorOnline(tenantId: string): boolean {
  return (presence.get(tenantId) ?? 0) > Date.now();
}

export type ConnectorUiStatus = 'online' | 'offline' | 'unconfigured';

export async function connectorRegistered(tenantId: string): Promise<boolean> {
  if (envConnectorEnabled(tenantId)) return true;
  if (!/^[0-9a-f-]{36}$/i.test(tenantId)) return false;
  const row = await db.queryOne<{ sri_connector_key_hash: string | null }>(
    'SELECT sri_connector_key_hash FROM tenant_settings WHERE tenant_id = $1',
    [tenantId],
  );
  return Boolean(row?.sri_connector_key_hash);
}

/** Estado visible en UI: online (vivo), offline (registrado parado), unconfigured. */
export async function getConnectorStatus(tenantId: string): Promise<{
  status: ConnectorUiStatus;
  online: boolean;
  registered: boolean;
}> {
  const online = isConnectorOnline(tenantId);
  const registered = online || (await connectorRegistered(tenantId));
  const status: ConnectorUiStatus = online ? 'online' : registered ? 'offline' : 'unconfigured';
  return { status, online, registered };
}

function envConnectorEnabled(tenantId: string): boolean {
  return (process.env.SRI_LOCAL_CONNECTOR_KEYS || '').split(';').some((entry) => {
    const separator = entry.indexOf('=');
    return separator > 0 && /^[0-9a-f-]{36}$/i.test(tenantId) &&
      entry.slice(0, separator).trim() === tenantId &&
      entry.slice(separator + 1).trim().length >= 32;
  });
}

function authenticateEnvConnector(supplied: string): string | null {
  for (const entry of (process.env.SRI_LOCAL_CONNECTOR_KEYS || '').split(';')) {
    const separator = entry.indexOf('=');
    if (separator < 1) continue;
    const tenantId = entry.slice(0, separator).trim();
    const secret = entry.slice(separator + 1).trim();
    if (!/^[0-9a-f-]{36}$/i.test(tenantId) || secret.length < 32) continue;
    const a = Buffer.from(secret);
    const b = Buffer.from(supplied);
    if (a.length === b.length && timingSafeEqual(a, b)) return tenantId;
  }
  return null;
}

export async function connectorTenantEnabled(tenantId: string): Promise<boolean> {
  if (isConnectorOnline(tenantId)) return true;
  return connectorRegistered(tenantId);
}

export async function authenticateConnector(req: Request): Promise<string | null> {
  const supplied = req.headers.get('x-sri-connector-key') || '';
  if (!supplied || supplied.length < 32) return null;
  const fromEnv = authenticateEnvConnector(supplied);
  if (fromEnv) return fromEnv;

  const prefix = supplied.slice(0, CONNECTOR_KEY_PREFIX_LEN);
  const row = await db.queryOne<{ tenant_id: string; sri_connector_key_hash: string }>(
    `SELECT tenant_id, sri_connector_key_hash FROM tenant_settings
     WHERE sri_connector_key_prefix = $1 AND sri_connector_key_hash IS NOT NULL`,
    [prefix],
  );
  if (!row?.sri_connector_key_hash) return null;
  const ok = await bcrypt.compare(supplied, row.sri_connector_key_hash);
  return ok ? row.tenant_id : null;
}

/** Emite una key de conector para el tenant tras login ATI. Rota cualquier key previa. */
export async function issueConnectorKey(tenantId: string, userId: string): Promise<string> {
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[0-9a-f-]{36}$/i.test(userId)) {
    throw new Error('Tenant o usuario inválido');
  }
  const connectorKey = randomBytes(32).toString('hex');
  const prefix = connectorKey.slice(0, CONNECTOR_KEY_PREFIX_LEN);
  const keyHash = await bcrypt.hash(connectorKey, 12);
  const existing = await db.queryOne<{ id: number }>(
    'SELECT id FROM tenant_settings WHERE tenant_id = $1',
    [tenantId],
  );
  if (existing) {
    await db.query(
      `UPDATE tenant_settings
       SET sri_connector_key_prefix = $1, sri_connector_key_hash = $2,
           sri_connector_registered_at = NOW(), sri_connector_registered_by = $3, updated_at = NOW()
       WHERE tenant_id = $4`,
      [prefix, keyHash, userId, tenantId],
    );
  } else {
    await db.query(
      `INSERT INTO tenant_settings
         (tenant_id, sri_connector_key_prefix, sri_connector_key_hash,
          sri_connector_registered_at, sri_connector_registered_by, updated_at)
       VALUES ($1, $2, $3, NOW(), $4, NOW())`,
      [tenantId, prefix, keyHash, userId],
    );
  }
  return connectorKey;
}

export async function claimConnectorJob(tenantId: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const job = await db.queryOne<any>(
      `SELECT id, ruc, clave_sri, fecha_desde, fecha_hasta, tipo_comprobante, action_type, options
       FROM scraping_jobs WHERE tenant_id = $1 AND status = 'PENDING'
       AND action_type IN ('DOWNLOAD_RECEIVED', 'DOWNLOAD_EMITTED', 'DOWNLOAD_BOTH', 'SCRAPE_RETENCIONES')
       AND EXISTS (SELECT 1 FROM emisores e WHERE e.ruc = scraping_jobs.ruc
         AND e.tenant_id = $1 AND e.activo = true)
       ORDER BY created_at ASC LIMIT 1`, [tenantId],
    );
    if (!job) return null;

    // Descifrar ANTES de marcar PROCESSING: si el claim HTTP se corta, el job no queda huérfano.
    let claveSri = job.clave_sri;
    try {
      if (!claveSri) {
        const emisor = await db.queryOne<{ clave_sri_encrypted: string | null }>(
          'SELECT clave_sri_encrypted FROM emisores WHERE ruc = $1 AND tenant_id = $2 AND activo = true',
          [job.ruc, tenantId],
        );
        if (emisor?.clave_sri_encrypted) claveSri = await encryption.decrypt(emisor.clave_sri_encrypted);
      }
    } catch {
      await db.query(
        `UPDATE scraping_jobs SET status = 'ERROR',
           progress_message = 'No se pudo descifrar la clave SRI del emisor.', updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2 AND status = 'PENDING'`,
        [job.id, tenantId],
      );
      continue;
    }
    if (!claveSri) {
      await db.query(
        `UPDATE scraping_jobs SET status = 'ERROR',
           progress_message = 'No hay clave SRI configurada para este RUC.', updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2 AND status = 'PENDING'`,
        [job.id, tenantId],
      );
      continue;
    }

    const claimed = await db.query<{ id: number }>(
      `UPDATE scraping_jobs SET status = 'PROCESSING', progress_message = 'Conector local: iniciando descarga', updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND status = 'PENDING'
       RETURNING id`, [job.id, tenantId],
    );
    if ((claimed.rowCount || claimed.rows.length) !== 1) continue;
    return {
      id: job.id, ruc: job.ruc, clave_sri: claveSri,
      fecha_desde: formatJobDateIso(job.fecha_desde), fecha_hasta: formatJobDateIso(job.fecha_hasta),
      tipo_comprobante: job.tipo_comprobante, action_type: job.action_type, options: job.options,
      tenant_id: tenantId,
    };
  }
  return null;
}

export async function getActiveConnectorJob(tenantId: string, jobId: number) {
  return db.queryOne<{ id: number; ruc: string; status: string }>(
    'SELECT id, ruc, status FROM scraping_jobs WHERE id = $1 AND tenant_id = $2', [jobId, tenantId],
  );
}

export async function connectorHasXml(tenantId: string, jobId: number, clave: string): Promise<boolean> {
  const job = await getActiveConnectorJob(tenantId, jobId);
  if (!job || job.status !== 'PROCESSING') throw new Error('Trabajo no activo');
  if (!/^\d{49}$/.test(clave)) throw new Error('Clave de acceso inválida');
  const row = await db.queryOne<{ tenant_id: string | null }>(
    'SELECT tenant_id FROM comprobantes WHERE clave_acceso = $1', [clave],
  );
  if (!row || row.tenant_id !== tenantId) return false;
  const xml = await resolveComprobanteXml(clave, { fetchFromSri: false });
  return Boolean(xml && xml.trim().length > 50);
}

/**
 * Persona natural: muchos proveedores facturan a la cédula (10 dígitos) en vez del
 * RUC (cédula + "001"). Ambos identifican al mismo contribuyente.
 */
export function identificacionCorrespondeARuc(identificacion: string | null | undefined, ruc: string): boolean {
  const id = String(identificacion || '').trim();
  if (!id) return false;
  if (id === ruc) return true;
  return /^\d{10}001$/.test(ruc) && id === ruc.slice(0, 10);
}

export async function persistConnectorXml(tenantId: string, jobId: number, clave: string, xml: string) {
  const job = await getActiveConnectorJob(tenantId, jobId);
  if (!job || job.status !== 'PROCESSING') throw new Error('Trabajo no activo');
  if (!/^\d{49}$/.test(clave) || typeof xml !== 'string' || xml.length < 50 || Buffer.byteLength(xml) > 2_000_000) {
    throw new Error('XML o clave de acceso inválida');
  }
  const parsed = await parseXmlComprobante(xml);
  if (parsed.claveAcceso !== clave || (parsed.rucEmisor !== job.ruc && !identificacionCorrespondeARuc(parsed.receptorIdentificacion, job.ruc))) {
    throw new Error('El XML no corresponde al trabajo y RUC autorizado');
  }
  const existing = await db.queryOne<{ id: string; tenant_id: string | null }>(
    'SELECT id, tenant_id FROM comprobantes WHERE clave_acceso = $1', [clave],
  );
  if (existing && existing.tenant_id !== tenantId) throw new Error('Comprobante pertenece a otro tenant');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'exa-sri-connector-'));
  const tmpPath = path.join(tmpDir, `${clave}.xml`);
  try {
    fs.writeFileSync(tmpPath, xml, { flag: 'wx' });
    if (!existing) {
      await db.query(
        `INSERT INTO comprobantes (id, clave_acceso, tipo, estado, receptor_identificacion, receptor_razon_social, tenant_id,
          emisor_ruc, emisor_razon_social, fecha_emision, serie, secuencial, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, 'PENDIENTE', $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
         ON CONFLICT (clave_acceso) DO NOTHING`,
        [
          clave,
          parsed.tipo,
          parsed.receptorIdentificacion || null,
          parsed.receptorRazonSocial || null,
          tenantId,
          parsed.rucEmisor || extractRuc(clave),
          parsed.razonSocialEmisor || null,
          parsed.fechaEmision,
          extractSerie(clave),
          extractSecuencial(clave),
        ],
      );
    }
    const owner = await db.queryOne<{ tenant_id: string | null }>(
      'SELECT tenant_id FROM comprobantes WHERE clave_acceso = $1', [clave],
    );
    if (!owner || owner.tenant_id !== tenantId) throw new Error('Comprobante pertenece a otro tenant');
    await updateComprobanteFromXml(db, tmpPath, clave, tenantId);
    const record = await db.queryOne<{ id: string; tenant_id: string | null; emisor_ruc: string | null }>(
      'SELECT id, tenant_id, emisor_ruc FROM comprobantes WHERE clave_acceso = $1', [clave],
    );
    if (!record || record.tenant_id !== tenantId) throw new Error('No se pudo guardar el comprobante');
    const fechaIso = extractFechaEmision(clave);
    const fecha = fechaIso ? new Date(`${fechaIso}T12:00:00Z`) : parsed.fechaEmision;
    await saveAutorizadoXml(record.id, extractRuc(record.emisor_ruc) || parsed.rucEmisor, clave, fecha, xml);
    await db.query(
      `UPDATE comprobantes SET estado = 'AUTORIZADO', estado_sri = COALESCE(estado_sri, 'AUTORIZADO'), updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`, [record.id, tenantId],
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

export async function progressConnectorJob(tenantId: string, jobId: number, message: string) {
  const msg = message.slice(0, 800);
  const updated = await db.query<{ id: number }>(
    `UPDATE scraping_jobs SET progress_message = $1, updated_at = NOW()
     WHERE id = $2 AND tenant_id = $3 AND status = 'PROCESSING'
     RETURNING id`, [msg, jobId, tenantId],
  );
  return (updated.rowCount || updated.rows.length) === 1;
}

export async function finishConnectorJob(tenantId: string, jobId: number, success: boolean, message: string) {
  const status = success ? 'COMPLETED' : 'ERROR';
  const updated = await db.query<{ id: number }>(
    `UPDATE scraping_jobs SET status = $1, progress_message = $2, updated_at = NOW()
     WHERE id = $3 AND tenant_id = $4 AND status = 'PROCESSING'
     RETURNING id`,
    [status, message.slice(0, 800), jobId, tenantId],
  );
  const ok = (updated.rowCount || updated.rows.length) === 1;
  if (ok) {
    await db.query('INSERT INTO scraping_job_logs (job_id, level, message) VALUES ($1, $2, $3)',
      [jobId, success ? 'success' : 'error', message.slice(0, 800)]);
    void avisarDescargaSri(jobId, success);
  }
  return ok;
}
