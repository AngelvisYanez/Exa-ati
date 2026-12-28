/**
 * La fecha de emisión es un día, no un instante. La base la entrega como medianoche del servidor y,
 * con el servidor en UTC, en Ecuador se vería el día anterior. Se fija a mediodía UTC para que el día
 * sea el mismo en cualquier zona horaria de América.
 */
export function fechaEmisionIso(valor: unknown): string | null {
  if (!valor) return null;
  let dia: string;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    dia = [
      String(valor.getFullYear()).padStart(4, '0'),
      String(valor.getMonth() + 1).padStart(2, '0'),
      String(valor.getDate()).padStart(2, '0'),
    ].join('-');
  } else {
    dia = String(valor).slice(0, 10);
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? `${dia}T12:00:00.000Z` : null;
}

/** Valida una fecha AAAA-MM-DD real (rechaza 2026-02-31). */
export function esFechaIso(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === valor;
}
