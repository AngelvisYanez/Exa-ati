/**
 * scripts/admin/apply-all-migrations.mjs
 *
 * Aplica migraciones SQL idempotentes a Neon (PostgreSQL) y/o MySQL local.
 *
 * Uso:
 *   node scripts/admin/apply-all-migrations.mjs           # ambos si hay credenciales
 *   node scripts/admin/apply-all-migrations.mjs --neon     # solo Neon
 *   node scripts/admin/apply-all-migrations.mjs --mysql    # solo MySQL
 */
import { config } from 'dotenv';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname, basename } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { Pool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';
import mysql from 'mysql2/promise';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '../..');
config({ path: resolve(root, '.env') });

neonConfig.webSocketConstructor = ws;

const args = new Set(process.argv.slice(2));

export const PG_FILES = [
  '001_init_postgres.sql',
  '002_add_contable_embeddings.sql',
  '002_empleados.sql',
  '003_add_cuentas_por_cobrar_pagar.sql',
  '003_asientos_inventario.sql',
  '004_roles_modulos.sql',
  '005_notificaciones.sql',
  'add_whatsapp_notif_columns.sql',
  '006_hot_table_indexes.sql',
  '006_tenant_plan.sql',
  '007_planes_suscripcion.sql',
  '008_payphone_suscripciones.sql',
  '009_multi_empresa_cuentas.sql',
  '010_suscripcion_ciclo_vida.sql',
  '011_email_plantillas_registro.sql',
  '011_leads_marketing.sql',
  '012_metodos_pago_admin.sql',
  '013_emisor_logo.sql',
  '014_ride_disenos.sql',
  '015_cuentas_bancarias_suscripcion.sql',
  '016_establecimientos_emisor.sql',
  '017_catalogo_productos.sql',
  '018_scraping_proxy_mode.sql',
  '019_sri_connector_key.sql',
  '020_assistant_proposals.sql',
  '021_demos.sql',
  '022_plan_unico.sql',
  '023_planes_ati.sql',
  '024_bendo_pagos.sql',
  '025_bendo_config.sql',
  '026_compras_costos.sql',
  '027_caja_gastos_cotizaciones.sql',
  '028_compras_foto.sql',
  '029_pago_en_revision.sql',
  '030_comprobantes_origen.sql',
  '031_whatsapp_destino.sql',
  '033_whatsapp_destino_grupos.sql',
  '034_whatsapp_avisos.sql',
];

export const MYSQL_FILES = [
  '001_init_mysql.sql',
  '002_add_contable_embeddings_mysql.sql',
  '002_empleados_mysql.sql',
  '003_add_cuentas_por_cobrar_pagar_mysql.sql',
  '003_asientos_inventario_mysql.sql',
  '004_roles_modulos_mysql.sql',
  '005_notificaciones_mysql.sql',
  'add_whatsapp_notif_columns_mysql.sql',
  '013_emisor_logo_mysql.sql',
  '014_ride_disenos_mysql.sql',
  '016_establecimientos_emisor_mysql.sql',
  '017_catalogo_productos_mysql.sql',
  '018_scraping_proxy_mode_mysql.sql',
  '019_sri_connector_key_mysql.sql',
  '020_assistant_proposals_mysql.sql',
  '021_demos_mysql.sql',
  '026_compras_costos_mysql.sql',
  '027_caja_gastos_cotizaciones_mysql.sql',
  '028_compras_foto_mysql.sql',
  '030_comprobantes_origen_mysql.sql',
  '031_whatsapp_destino_mysql.sql',
  '032_claude_agent_mysql.sql',
  '033_whatsapp_destino_grupos_mysql.sql',
  '034_whatsapp_avisos_mysql.sql',
];

export const EXPECTED_TABLES_PG = [
  'asientos',
  'asiento_lineas',
  'inventario_movimientos',
  'empleados',
  'cuentas_por_cobrar',
  'cuentas_por_pagar',
  'pagos_cuentas',
  'contable_embeddings',
  'roles',
  'modulos',
  'rol_modulos',
  'notificaciones',
  'planes_suscripcion',
  'plan_modulos',
  'pagos_suscripcion',
  'cuentas',
  'tenant_usuarios',
  'email_plantillas',
  'leads_marketing',
  'metodos_pago',
  'ride_disenos',
  'cuentas_bancarias_suscripcion',
  'establecimientos_emisor',
  'categorias_producto',
  'compras_inventario',
  'proveedor_productos',
  'producto_costos',
  'comprobante_lineas',
  'caja_sesiones',
  'caja_movimientos',
  'gastos',
  'cotizaciones',
  'cotizacion_lineas',
  'compras_foto',
  'assistant_proposals',
  'demo_sesiones',
  'demo_reservas',
  'bendo_webhook_eventos',
];

// Solo tablas con migración MySQL propia (006-012 y 015 son exclusivas de PG).
export const EXPECTED_TABLES_MYSQL = [
  'asientos',
  'asiento_lineas',
  'inventario_movimientos',
  'empleados',
  'cuentas_por_cobrar',
  'cuentas_por_pagar',
  'pagos_cuentas',
  'contable_embeddings',
  'roles',
  'modulos',
  'rol_modulos',
  'notificaciones',
  'ride_disenos',
  'establecimientos_emisor',
  'categorias_producto',
  'compras_inventario',
  'proveedor_productos',
  'producto_costos',
  'comprobante_lineas',
  'caja_sesiones',
  'caja_movimientos',
  'gastos',
  'cotizaciones',
  'cotizacion_lineas',
  'compras_foto',
  'assistant_proposals',
  'demo_sesiones',
  'demo_reservas',
];

/** Columnas críticas post-018/019/030/031 (tabla → columnas). */
export const EXPECTED_COLUMNS = [
  { table: 'tenant_settings', columns: ['scraping_use_proxy', 'sri_connector_key_prefix', 'sri_connector_key_hash'] },
  { table: 'emisores', columns: ['notif_email', 'whatsapp_notif_documentos', 'password_certificado', 'whatsapp_destino', 'whatsapp_destino_nombre', 'whatsapp_avisos', 'whatsapp_limite_diario'] },
  // Los cupos de planes ATI solo existen en PostgreSQL.
  { table: 'cuenta_consumos_ati', columns: ['dia', 'emisor_id'], pgOnly: true },
  { table: 'comprobantes', columns: ['origen'] },
];

function maskUrl(url) {
  return String(url).replace(/:([^@/]+)@/, ':****@');
}

/** Split SQL into statements, keeping DO $$ ... $$ blocks intact. */
function splitSql(sql) {
  const cleaned = sql
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (line.trimStart().startsWith('--') ? '' : line))
    .join('\n');

  const statements = [];
  let buf = '';
  let inDollar = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next2 = cleaned.slice(i, i + 2);

    if (next2 === '$$') {
      inDollar = !inDollar;
      buf += '$$';
      i++;
      continue;
    }

    if (ch === ';' && !inDollar) {
      const stmt = buf.trim();
      if (stmt.length > 0) statements.push(stmt);
      buf = '';
      continue;
    }

    buf += ch;
  }

  const tail = buf.trim();
  if (tail.length > 0) statements.push(tail);
  return statements;
}

async function applyPostgresFile(client, filePath) {
  const name = basename(filePath);
  let sql = readFileSync(filePath, 'utf-8');
  // Strip UTF-8 BOM
  if (sql.charCodeAt(0) === 0xfeff) sql = sql.slice(1);
  const statements = splitSql(sql);
  let ok = 0;
  let warn = 0;

  for (const stmt of statements) {
    try {
      await client.query(stmt);
      ok++;
    } catch (err) {
      const msg = err.message || String(err);
      if (
        /already exists|duplicate/i.test(msg) ||
        (err.code === '42701') // duplicate_column
      ) {
        ok++;
      } else {
        console.error(`    ❌ ${name}: ${msg.split('\n')[0]}`);
        warn++;
      }
    }
  }

  console.log(`  ✅ ${name} — stmts OK/skip: ${ok}, errores: ${warn}`);
  return warn;
}

async function migrateNeon() {
  const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) {
    console.log('⏭️  Neon: sin DATABASE_URL / DIRECT_DATABASE_URL');
    return { skipped: true };
  }

  console.log(`\n🚀 Neon PostgreSQL → ${maskUrl(url)}`);
  const pool = new Pool({ connectionString: url });
  const client = await pool.connect();
  let errors = 0;

  try {
    for (const file of PG_FILES) {
      const path = resolve(root, 'prisma/migrations', file);
      if (!existsSync(path)) {
        console.log(`  ⚠️  faltante: ${file}`);
        continue;
      }
      errors += await applyPostgresFile(client, path);
    }

    const res = await client.query(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[])
       ORDER BY table_name`,
      [EXPECTED_TABLES_PG]
    );
    const present = new Set(res.rows.map((r) => r.table_name));
    console.log('\n  📋 Tablas clave:');
    for (const t of EXPECTED_TABLES_PG) {
      console.log(`     ${present.has(t) ? '✓' : '✗'} ${t}`);
      if (!present.has(t)) errors++;
    }

    console.log('\n  📋 Columnas clave:');
    for (const { table, columns } of EXPECTED_COLUMNS) {
      const cols = await client.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = $1
           AND column_name = ANY($2::text[])`,
        [table, columns]
      );
      const presentCols = new Set(cols.rows.map((r) => r.column_name));
      for (const col of columns) {
        const okCol = presentCols.has(col);
        console.log(`     ${okCol ? '✓' : '✗'} ${table}.${col}`);
        if (!okCol) errors++;
      }
    }
  } finally {
    client.release();
    await pool.end();
  }

  return { skipped: false, errors };
}

function readMysqlConfig() {
  // Prefer explicit env; fall back to common local defaults (even if commented in .env)
  const host = process.env.DB_HOST || process.env.MYSQL_HOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || process.env.MYSQL_PORT || '3306', 10);
  const database = process.env.DB_NAME || process.env.MYSQL_DATABASE || 'db_sri';
  const user = process.env.DB_USER || process.env.MYSQL_USER || 'root';
  const password = process.env.DB_PASSWORD ?? process.env.MYSQL_PASSWORD ?? '';

  // Also try parsing commented MySQL lines from .env for password if empty
  let pass = password;
  if (!process.env.DB_PASSWORD && !process.env.MYSQL_PASSWORD) {
    try {
      const envText = readFileSync(resolve(root, '.env'), 'utf-8');
      const m = envText.match(/^\s*#?\s*DB_PASSWORD=(.*)$/m);
      if (m) pass = m[1].trim().replace(/^["']|["']$/g, '');
    } catch {
      /* ignore */
    }
  }

  return { host, port, database, user, password: pass };
}

async function migrateMysql() {
  const cfg = readMysqlConfig();
  console.log(`\n🚀 MySQL → ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}`);

  let conn;
  try {
    conn = await mysql.createConnection({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      multipleStatements: true,
    });
  } catch (err) {
    console.log(`⏭️  MySQL no disponible: ${(err.message || err).split('\n')[0]}`);
    return { skipped: true, reason: err.message };
  }

  let errors = 0;
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${cfg.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await conn.changeUser({ database: cfg.database });

    for (const file of MYSQL_FILES) {
      const path = resolve(root, 'prisma/migrations', file);
      if (!existsSync(path)) {
        console.log(`  ⚠️  faltante: ${file}`);
        continue;
      }
      let sql = readFileSync(path, 'utf-8');
      if (sql.charCodeAt(0) === 0xfeff) sql = sql.slice(1);
      try {
        await conn.query(sql);
        console.log(`  ✅ ${file}`);
      } catch (err) {
        const msg = err.message || String(err);
        if (/already exists|Duplicate/i.test(msg)) {
          console.log(`  ⏭️  ${file} (ya aplicado / parcial)`);
        } else {
          // Fallback: ejecutar statement a statement (útil si el dump tiene BOM/orden raro)
          const stmts = splitSql(sql);
          let fileErrs = 0;
          for (const stmt of stmts) {
            try {
              await conn.query(stmt);
            } catch (e2) {
              const m2 = e2.message || String(e2);
              if (!/already exists|Duplicate/i.test(m2)) {
                console.error(`    ❌ ${file}: ${m2.split('\n')[0]}`);
                fileErrs++;
              }
            }
          }
          if (fileErrs === 0) {
            console.log(`  ✅ ${file} (por statements)`);
          } else {
            console.error(`  ❌ ${file}: ${fileErrs} error(es) — ${msg.split('\n')[0]}`);
            errors += fileErrs;
          }
        }
      }
    }

    const [rows] = await conn.query(
      `SELECT table_name AS name FROM information_schema.tables
       WHERE table_schema = ? AND table_name IN (?)`,
      [cfg.database, EXPECTED_TABLES_MYSQL]
    );
    const present = new Set(rows.map((r) => r.name));
    console.log('\n  📋 Tablas clave:');
    for (const t of EXPECTED_TABLES_MYSQL) {
      console.log(`     ${present.has(t) ? '✓' : '✗'} ${t}`);
      if (!present.has(t)) errors++;
    }

    console.log('\n  📋 Columnas clave:');
    for (const { table, columns } of EXPECTED_COLUMNS.filter((c) => !c.pgOnly)) {
      const [cols] = await conn.query(
        `SELECT column_name AS name FROM information_schema.columns
         WHERE table_schema = ? AND table_name = ? AND column_name IN (?)`,
        [cfg.database, table, columns]
      );
      const presentCols = new Set(cols.map((r) => r.name));
      for (const col of columns) {
        const okCol = presentCols.has(col);
        console.log(`     ${okCol ? '✓' : '✗'} ${table}.${col}`);
        if (!okCol) errors++;
      }
    }
  } finally {
    await conn.end();
  }

  return { skipped: false, errors };
}

async function main() {
  const onlyNeon = args.has('--neon') && !args.has('--mysql');
  const onlyMysql = args.has('--mysql') && !args.has('--neon');
  const doNeon = onlyNeon || !onlyMysql;
  const doMysql = onlyMysql || !onlyNeon;

  console.log('OFSERCONT — apply-all-migrations');
  console.log(`Targets: ${[doNeon && 'neon', doMysql && 'mysql'].filter(Boolean).join(' + ')}`);

  let totalErrors = 0;

  if (doNeon) {
    const r = await migrateNeon();
    if (!r.skipped) totalErrors += r.errors || 0;
  }

  if (doMysql) {
    const r = await migrateMysql();
    if (!r.skipped) totalErrors += r.errors || 0;
  }

  console.log(
    totalErrors === 0
      ? '\n✅ Migraciones aplicadas / verificadas sin errores bloqueantes'
      : `\n⚠️  Completado con ${totalErrors} incidencia(s) — revisa el log`
  );
  process.exit(totalErrors > 0 ? 1 : 0);
}

// Solo ejecutar cuando se invoca directamente (permite importar las listas).
const isMain =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main().catch((err) => {
    console.error('❌ Fatal:', err.message);
    process.exit(1);
  });
}
