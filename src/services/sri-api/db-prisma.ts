import { neon, Pool, neonConfig, type PoolClient, type NeonQueryFunction } from '@neondatabase/serverless';
import { PrismaPg } from '@prisma/adapter-pg';
import ws from 'ws';
import { Pool as PgPool } from 'pg';
import { PrismaClient } from '@prisma/client';
type QueryResultRow = any;
import { randomUUID } from 'crypto';

neonConfig.webSocketConstructor = ws;

function databaseUrl(): string {
  const cs = process.env.DATABASE_URL;
  if (!cs) throw new Error('[DB] DATABASE_URL no está definido.');
  return cs;
}

/** Postgres de Docker (localhost / db) no habla el protocolo HTTP de Neon. */
function usesLocalPg(): boolean {
  const cs = process.env.DATABASE_URL;
  if (!cs) return false;
  try {
    const host = new URL(cs.replace(/^postgres(ql)?:/i, 'http:')).hostname;
    return host === 'localhost' || host === '127.0.0.1' || host === 'db';
  } catch {
    return /@(localhost|127\.0\.0\.1|db)(:\d+)?\//.test(cs);
  }
}

// ─── Variables globales (persisten en warm starts de Vercel) ──────
declare global {
  // fullResults:true → rowCount real en UPDATE/DELETE (sin esto claim del conector queda huérfano)
  var __neonSql: NeonQueryFunction<false, true> | undefined;
  var __txPool: Pool | undefined;
  var __pgPool: PgPool | undefined;
  var __prismaInstance: PrismaClient | undefined;
}

function getLocalPool(): PgPool {
  if (!global.__pgPool) {
    global.__pgPool = new PgPool({ connectionString: databaseUrl(), max: 10 });
  }
  return global.__pgPool;
}

export function getPrisma(): PrismaClient {
  if (!global.__prismaInstance) {
    if (usesLocalPg()) {
      const adapter = new PrismaPg({ connectionString: databaseUrl() });
      global.__prismaInstance = new PrismaClient({ adapter });
    } else {
      global.__prismaInstance = new PrismaClient();
    }
  }
  return global.__prismaInstance;
}

// ─── Helper: limpiar URL para WebSocket ───────────────────────────
// El driver por WebSocket (Pool) no necesita channel_binding=require
// (es solo para pgbouncer TCP) y puede causar "Connection terminated unexpectedly".
function cleanForWs(cs: string): string {
  return cs
    .replace(/[?&]channel_binding=require/gi, '')
    .replace(/[?&]channel_binding=\w+/gi, '')
    .replace(/[?&]sslmode=require/gi, '')
    .replace(/[?&]ssl=true/gi, '')
    .replace(/([?&])+$/g, '')
    .replace(/\?$/, '');
}

// ─── HTTP / sin estado (neon) ─────────────────────────────────────
// Recomendado para queries simples. La URL puede ser la pooled con
// todos sus parámetros; el endpoint HTTP los ignora.
function getSql(): NeonQueryFunction<false, true> {
  if (!global.__neonSql) {
    const cs = process.env.DATABASE_URL;
    if (!cs) throw new Error('[DB:Neon] DATABASE_URL no está definido.');
    // fullResults aporta rowCount en mutaciones; el default solo devolvía filas ([] → rowCount 0).
    global.__neonSql = neon(cs, { fullResults: true });
  }
  return global.__neonSql;
}

// ─── WebSocket Pool (solo para transacciones) ────────────────────
// Se necesita pool.connect() para BEGIN/COMMIT/ROLLBACK.
function getTxPool(): Pool {
  if (!global.__txPool) {
    const cs = process.env.DATABASE_URL;
    if (!cs) throw new Error('[DB:Neon] DATABASE_URL no está definido.');
    global.__txPool = new Pool({
      connectionString: cleanForWs(cs),
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
    global.__txPool.on('error', (err: Error) => {
      console.error('[DB:Neon] tx pool error:', err.message);
    });
  }
  return global.__txPool;
}

// Reintento para el pool transaccional si se cae la conexión.
async function withTxPool<T>(fn: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = getTxPool();
  try {
    return await fn(pool);
  } catch (err: any) {
    if (/Connection terminated unexpectedly|Connection terminated|server closed the connection|terminated/i.test(err?.message || '')) {
      console.warn('[DB:Neon] conexión caída en tx pool, recreando...');
      const old = global.__txPool;
      global.__txPool = undefined;
      getTxPool(); // fuerza recreación
      try {
        return await fn(global.__txPool!);
      } finally {
        old?.end().catch(() => {});
      }
    }
    throw err;
  }
}

// Reintento para la API HTTP si hay fallos transitorios de red o fetch
async function withHttpRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const errMsg = err?.message || String(err || '');
      const isTransientFetchError =
        /fetch failed|socket hung up|ETIMEDOUT|ENOTFOUND|ECONNRESET|Connection terminated|network timeout/i.test(errMsg) ||
        err?.name === 'TypeError';

      if (isTransientFetchError && attempt < maxRetries) {
        console.warn(`[DB:Neon] Reintento consulta HTTP (${attempt + 1}/${maxRetries}) tras error de red: ${errMsg}`);
        await new Promise((r) => setTimeout(r, 250 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function unwrapNeonResult<T>(result: unknown): { rows: T[]; rowCount: number } {
  if (Array.isArray(result)) {
    return { rows: result as T[], rowCount: result.length };
  }
  const full = result as { rows?: T[]; rowCount?: number | null };
  const rows = (full.rows || []) as T[];
  return { rows, rowCount: full.rowCount ?? rows.length };
}

// ─── Export ───────────────────────────────────────────────────────
export const dbPrisma = {
  // -----------------------------------------------------------------
  // QUERY – por HTTP (sin conexiones persistentes)
  // -----------------------------------------------------------------
  async query<T extends QueryResultRow = any>(
    text: string,
    params?: any[]
  ): Promise<{ rows: T[]; rowCount: number }> {
    const start = Date.now();
    const operation = text.trim().split(/\s+/)[0].toUpperCase();

    // Reindexar ? → $1, $2 (para queries que migraron de MySQL)
    let reindexedText = text;
    if (reindexedText.includes('?')) {
      let paramIndex = 1;
      reindexedText = reindexedText.replace(/\?/g, () => `$${paramIndex++}`);
    }

    if (usesLocalPg()) {
      const result = await getLocalPool().query(reindexedText, params || []);
      const duration = Date.now() - start;
      if (process.env.NODE_ENV === 'development' || duration > 800) {
        console.log(`[DB:Postgres] ${operation} → ${duration}ms`);
      }
      return {
        rows: result.rows as T[],
        rowCount: result.rowCount ?? result.rows.length,
      };
    }

    const sql = getSql();
    const result = await withHttpRetry(() => sql.query(reindexedText, params || []));

    const duration = Date.now() - start;
    if (process.env.NODE_ENV === 'development' || duration > 800) {
      console.log(`[DB:Neon] ${operation} → ${duration}ms`);
    }

    return unwrapNeonResult<T>(result);
  },

  async queryOne<T extends QueryResultRow = any>(
    text: string,
    params?: any[]
  ): Promise<T | null> {
    const result = await this.query<T>(text, params);
    return result.rows[0] || null;
  },

  async queryAll<T extends QueryResultRow = any>(
    text: string,
    params?: any[]
  ): Promise<T[]> {
    const result = await this.query<T>(text, params);
    return result.rows;
  },

  // -----------------------------------------------------------------
  // GET CLIENT – obtiene un cliente del pool WebSocket
  // -----------------------------------------------------------------
  async getClient(): Promise<PoolClient> {
    if (usesLocalPg()) {
      return getLocalPool().connect() as unknown as PoolClient;
    }
    return withTxPool((p) => p.connect());
  },

  // -----------------------------------------------------------------
  // TRANSACTION – usa el pool WebSocket (BEGIN/COMMIT/ROLLBACK)
  // -----------------------------------------------------------------
  async transaction<T>(
    callback: (client: any) => Promise<T>
  ): Promise<T> {
    if (usesLocalPg()) {
      const client = await getLocalPool().connect();
      try {
        await client.query('BEGIN');
        const result = await callback(client);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const client = await withTxPool((p) => p.connect());
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  },

  // -----------------------------------------------------------------
  // INSERT – por HTTP
  // -----------------------------------------------------------------
  async insert<T extends QueryResultRow = any>(
    table: string,
    data: Record<string, any>,
    returning: string = '*'
  ): Promise<T | null> {
    if (!data || Object.keys(data).length === 0) {
      throw new Error(`No data provided for insert into table "${table}"`);
    }

    const isUuidTable = ['usuarios', 'tenants', 'emisores', 'comprobantes', 'tenant_settings', 'notificaciones', 'pagos_suscripcion', 'cuentas'].includes(table);
    if (isUuidTable && !data.id) {
      data.id = randomUUID();
    }

    // Tablas sin timestamps / solo created_at
    const noTimestampTables = new Set([
      'asiento_lineas',
      'posiciones_fiscales_lineas',
    ]);
    const createdAtOnlyTables = new Set([
      'inventario_movimientos',
      'auditoria',
      'comprobante_xmls',
      'tipos_documento_sri',
      'tipos_sustento_tributario',
      'motivos_traslado',
    ]);

    if (!noTimestampTables.has(table)) {
      if (!data.created_at) {
        data.created_at = new Date();
      }
      if (!createdAtOnlyTables.has(table) && !data.updated_at) {
        data.updated_at = new Date();
      }
    }

    const keys = Object.keys(data);
    const values = Object.values(data);
    const columns = keys.map((k) => `"${k}"`).join(', ');
    const placeholders = keys.map((_, i) => `$${i + 1}`).join(', ');
    const returningClause = returning === '*' ? '*' : returning;

    const queryStr = `INSERT INTO "${table}" (${columns}) VALUES (${placeholders}) RETURNING ${returningClause}`;
    if (usesLocalPg()) {
      const result = await getLocalPool().query(queryStr, values);
      return (result.rows as T[])[0] || null;
    }
    const sql = getSql();
    const result = await withHttpRetry(() => sql.query(queryStr, values));
    return unwrapNeonResult<T>(result).rows[0] || null;
  },

  // -----------------------------------------------------------------
  // UPDATE – por HTTP
  // -----------------------------------------------------------------
  async update<T extends QueryResultRow = any>(
    table: string,
    data: Record<string, any>,
    where: string,
    whereParams: any[],
    returning: string = '*',
    options?: { strict?: boolean }
  ): Promise<T[]> {
    if (!data || Object.keys(data).length === 0) {
      throw new Error(`No data provided for update in table "${table}"`);
    }

    const keys = Object.keys(data);
    const values = Object.values(data);
    const setClause = keys.map((key, i) => `"${key}" = $${i + 1}`).join(', ');

    let paramIndex = values.length + 1;
    const reindexedWhere = where.replace(/\?|\$\d+/g, () => `$${paramIndex++}`);

    const returningClause = returning === '*' ? '*' : returning;
    const queryStr = `UPDATE "${table}" SET ${setClause} WHERE ${reindexedWhere} RETURNING ${returningClause}`;

    if (usesLocalPg()) {
      const result = await getLocalPool().query(queryStr, [...values, ...whereParams]);
      if (options?.strict && result.rows.length === 0) {
        throw new Error(`Record to update in "${table}" was not found.`);
      }
      return result.rows as T[];
    }

    const sql = getSql();
    const result = await withHttpRetry(() => sql.query(queryStr, [...values, ...whereParams]));
    const { rows } = unwrapNeonResult<T>(result);

    if (options?.strict && rows.length === 0) {
      throw new Error(`Record to update in "${table}" was not found.`);
    }

    return rows;
  },
};
