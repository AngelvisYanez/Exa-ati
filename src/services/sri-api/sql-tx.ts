/** Utilidades para transacciones que corren en PostgreSQL y en MySQL. */
export type Tx = { query: (sql: string, params: unknown[]) => Promise<unknown> };

/** El cliente de una transacción es el del driver: cambia el marcador y la forma de la respuesta. */
export async function ejecutar<T>(tx: Tx, sql: string, params: unknown[]): Promise<T[]> {
  if (process.env.DATABASE_URL) return (await tx.query(sql, params) as { rows: T[] }).rows;
  return (await tx.query(sql.replace(/\$\d+/g, '?'), params) as [T[]])[0];
}

export const esDuplicado = (error: unknown) => /duplicate|unique/i.test(error instanceof Error ? error.message : String(error));
export const redondear = (value: number, decimales: number) => Number(value.toFixed(decimales));

/** Columna DATE como AAAA-MM-DD, sin pasar por la zona horaria del servidor. */
export const fechaIso = (columna: string) => process.env.DATABASE_URL ? `TO_CHAR(${columna}, 'YYYY-MM-DD')` : `DATE_FORMAT(${columna}, '%Y-%m-%d')`;
