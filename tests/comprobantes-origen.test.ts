import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';
import { MYSQL_FILES, PG_FILES } from '../scripts/admin/apply-all-migrations.mjs';

const sql = (nombre: string) => readFileSync(`prisma/migrations/${nombre}`, 'utf8');

it('la migración 030 agrega el origen, se puede repetir y conserva lo que ya hubiera', async () => {
  const pg = new PGlite();
  await pg.exec("CREATE TABLE comprobantes (id int); INSERT INTO comprobantes VALUES (1)");
  await pg.exec(sql('030_comprobantes_origen.sql'));
  await pg.exec("INSERT INTO comprobantes (id, origen) VALUES (2, 'POS')");
  await pg.exec(sql('030_comprobantes_origen.sql'));
  expect((await pg.query("SELECT id FROM comprobantes c WHERE c.origen = 'POS'")).rows).toEqual([{ id: 2 }]);
  await pg.exec(sql('030_comprobantes_origen_down.sql'));
  expect((await pg.query('SELECT * FROM comprobantes ORDER BY id')).rows).toEqual([{ id: 1 }, { id: 2 }]);
  await pg.close();
}, 60_000);

it('la 030 está en la lista de ambos motores', () => {
  expect(PG_FILES).toContain('030_comprobantes_origen.sql');
  expect(MYSQL_FILES).toContain('030_comprobantes_origen_mysql.sql');
});
