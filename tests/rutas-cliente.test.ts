import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const archivos = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? archivos(p) : /\.tsx?$/.test(n) ? [p] : [];
});
const existe = (partes: string[], dir = join('src', 'app', 'api')): boolean => {
  if (!partes.length) return existsSync(join(dir, 'route.ts'));
  if (!existsSync(dir)) return false;
  return readdirSync(dir).filter((n) => n === partes[0] || n.startsWith('['))
    .some((n) => existe(n.startsWith('[...') ? [] : partes.slice(1), join(dir, n)));
};

/** Pendientes conocidos: Contactos llama a estas rutas y no existen. Quitar al implementarlas. */
const PENDIENTES = ['sri/validar', 'sri/contribuyente'];

describe('rutas que llama la interfaz', () => {
  it('cada ruta fija /api/… tiene su route.ts', () => {
    const rutas = new Set<string>();
    for (const f of archivos('src').filter((a) => !a.includes(`${join('app', 'api')}`) && !a.includes('__tests__'))) {
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/(?:apiFetch|fetch)\(\s*["'`]\/api\/([\w\-/]+)["'?]/g)) rutas.add(m[1]);
      if (f.endsWith('sriClient.ts')) for (const m of s.matchAll(/request\(\s*["'`]\/([\w\-/]+)["'?]/g)) rutas.add(m[1]);
    }
    expect(rutas.size).toBeGreaterThan(40);
    expect([...rutas].filter((r) => !PENDIENTES.includes(r) && !existe(r.split('/').filter(Boolean)))).toEqual([]);
  });
});
