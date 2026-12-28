/**
 * Convierte Excel, CSV y Word en texto para el asistente, sin proveedor de IA y sin guardar nada.
 * Las sumas de las tablas se calculan aquí con todas las filas: el modelo solo ve una parte y no debe sumar.
 */
import { inflateRawSync } from 'zlib';
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { CatalogoInvalido } from './catalogo-productos';

export const MAX_TEXTO = 30_000;
const MAX_DESCOMPRIMIDO = 25 * 1024 * 1024;
const MAX_HOJAS = 20;
const MAX_COLUMNAS = 40;
const MAX_CELDA = 200;

type Celda = string | number | null;
type Fila = { numero: number; celdas: Celda[] };
export type TextoArchivo = { texto: string; truncado: boolean };

const danado = () => new CatalogoInvalido('El archivo está dañado o no se puede abrir. Vuelve a guardarlo e inténtalo de nuevo.', 422);

/** Lee un ZIP comprobando el tamaño real de cada parte: el declarado puede ser falso. */
export function leerZip(bytes: Buffer): Map<string, Buffer> {
  const fin = bytes.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const partes = new Map<string, Buffer>();
  let restante = MAX_DESCOMPRIMIDO;
  try {
    if (fin < 0) throw danado();
    let posicion = bytes.readUInt32LE(fin + 16);
    for (let i = bytes.readUInt16LE(fin + 10); i > 0; i--) {
      if (bytes.readUInt32LE(posicion) !== 0x02014b50) throw danado();
      const metodo = bytes.readUInt16LE(posicion + 10), comprimido = bytes.readUInt32LE(posicion + 20);
      const nombre = bytes.readUInt16LE(posicion + 28), local = bytes.readUInt32LE(posicion + 42);
      const inicio = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
      const contenido = bytes.subarray(inicio, inicio + comprimido);
      if (metodo !== 0 && metodo !== 8) throw danado();
      const datos = metodo === 8 ? inflateRawSync(contenido, { maxOutputLength: Math.max(1, restante) }) : contenido;
      restante -= datos.length;
      if (restante < 0) throw new RangeError();
      partes.set(bytes.toString('utf8', posicion + 46, posicion + 46 + nombre), datos);
      posicion += 46 + nombre + bytes.readUInt16LE(posicion + 30) + bytes.readUInt16LE(posicion + 32);
    }
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' || (error instanceof RangeError && restante < 0)) {
      throw new CatalogoInvalido('El archivo tiene demasiado contenido. Divídelo en partes más pequeñas.', 413);
    }
    throw danado();
  }
  return partes;
}

/** Separador decimal de una columna escrita como texto, o null si «1.234» no permite saberlo. */
function separadorDecimal(valores: string[]): '.' | ',' | null {
  let punto = false, coma = false, dudoso = false;
  for (const v of valores) {
    if (/^-?\d+$/.test(v)) continue;
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(v) || /^-?\d{1,3}(\.\d{3}){2,}$/.test(v)) coma = true;
    else if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(v) || /^-?\d{1,3}(,\d{3}){2,}$/.test(v)) punto = true;
    else if (/^-?[1-9]\d{0,2}[.,]\d{3}$/.test(v)) dudoso = true;
    else if (/^-?\d+\.\d+$/.test(v)) punto = true;
    else if (/^-?\d+,\d+$/.test(v)) coma = true;
    else return null;
  }
  if (punto && coma) return null;
  if (coma) return ',';
  return punto || !dudoso ? '.' : null;
}

function sumarColumna(valores: Celda[]): number | null {
  const presentes = valores.filter((v) => v !== null);
  if (presentes.length < 2) return null;
  const textos = presentes.filter((v) => typeof v === 'string').map((v) => v.replace(/^\s*(-?)\s*(?:US)?\$?\s*/, '$1').trim());
  // Los códigos con ceros a la izquierda y las identificaciones no son cantidades.
  if (textos.some((v) => /^0\d/.test(v) || /^\d{9,}$/.test(v)) || presentes.some((v) => typeof v === 'number' && v >= 1e9)) return null;
  const decimal = separadorDecimal(textos);
  if (!decimal) return null;
  const numeros = textos.map((v) => Number(decimal === ',' ? v.replaceAll('.', '').replace(',', '.') : v.replaceAll(',', '')));
  const suma = [...numeros, ...presentes.filter((v) => typeof v === 'number')].reduce((a, b) => a + b, 0);
  return Number.isFinite(suma) ? Math.round(suma * 100) / 100 : null;
}

const NO_SUMABLE = /ruc|c[eé]dula|identific|c[oó]d|n[uú]m|n[°º]|tel[eé]f|celular|clave|\bid\b|a[nñ]o|mes|precio|unitario|p\.?\s*u\.?\b|%|porcentaje|tasa/i;
const esTotal = ({ celdas }: Fila) => celdas.some((c) => typeof c === 'string' && /^\s*(?:gran\s+|sub[\s-]*)?total(?:es)?(?:\s+general)?\s*:?\s*$/i.test(c));
const escribir = (celda: Celda) => celda === null ? '' : String(celda).replace(/\s+/g, ' ').trim().slice(0, MAX_CELDA);

/** Resumen calculado con toda la tabla y las primeras filas que caben. */
export function describirTabla(titulo: string, todas: Fila[], espacio: number): TextoArchivo {
  const filas = todas.filter(({ celdas }) => celdas.some((c) => c !== null && c !== ''));
  if (!filas.length) return { texto: `${titulo}: vacía.`, truncado: false };
  const ocupadas = ({ celdas }: Fila) => celdas.filter((c) => c !== null && c !== '').length;
  const ancho = filas.slice(0, 200).reduce((mayor, f) => Math.max(mayor, ocupadas(f)), 0);
  const indice = filas.slice(0, 15).findIndex((f) => ocupadas(f) >= Math.max(2, ancho / 2) && f.celdas.every((c) => typeof c !== 'number' && !/^\s*-?\$?[\d.,]+\s*$/.test(c ?? '')));
  const encabezado = indice >= 0 ? filas[indice] : null;
  const datos = filas.slice(indice + 1);
  const registros = datos.filter((f) => !esTotal(f));
  const columnas = Math.min(MAX_COLUMNAS, filas.reduce((mayor, f) => Math.max(mayor, f.celdas.length), 0));
  const sumas: string[] = [];
  for (let i = 0; encabezado && i < columnas; i++) {
    const nombre = escribir(encabezado.celdas[i] ?? null);
    if (!nombre || NO_SUMABLE.test(nombre)) continue;
    const suma = sumarColumna(registros.map(({ celdas }) => celdas[i] === '' ? null : celdas[i] ?? null));
    if (suma !== null) sumas.push(`${nombre} = ${suma}`);
  }
  const resumen = [
    `${titulo}: ${registros.length} filas de datos${datos.length > registros.length ? ' (sin contar las filas de total)' : ''}.`,
    ...(sumas.length ? [`Sumas exactas de todas las filas de datos: ${sumas.join('; ')}.`] : []),
    'Cada línea empieza con el número de fila del archivo.',
  ].join('\n');
  const lineas: string[] = [];
  let usado = resumen.length;
  for (const { numero, celdas } of filas) {
    const linea = `${numero}: ${celdas.slice(0, columnas).map(escribir).join(' | ')}`;
    if (usado + linea.length + 1 > espacio) break;
    usado += linea.length + 1;
    lineas.push(linea);
  }
  const truncado = lineas.length < filas.length;
  return { texto: [resumen, ...lineas, ...(truncado ? [`(Solo se muestran las primeras ${lineas.length} de ${filas.length} filas.)`] : [])].join('\n'), truncado };
}

function valorExcel(valor: ExcelJS.CellValue): Celda {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'number' || typeof valor === 'string') return valor;
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (valor instanceof Date) return Number.isNaN(valor.getTime()) ? null : valor.toISOString().replace(/T00:00:00\.000Z$/, '').replace('T', ' ').slice(0, 16);
  if ('richText' in valor) return valor.richText.map(({ text }) => text).join('');
  if ('error' in valor) return String(valor.error);
  if ('hyperlink' in valor) return valorExcel(valor.text as ExcelJS.CellValue);
  return 'result' in valor ? valorExcel(valor.result as ExcelJS.CellValue) : null;
}

export async function leerExcel(bytes: Buffer): Promise<TextoArchivo> {
  const libro = new ExcelJS.Workbook();
  try {
    // Los rangos combinados o con formato pueden abarcar millones de celdas vacías; no aportan datos.
    await libro.xlsx.load(bytes as unknown as Parameters<typeof libro.xlsx.load>[0], { ignoreNodes: ['mergeCells', 'dataValidations', 'conditionalFormatting', 'extLst', 'drawing', 'picture', 'legacyDrawing', 'tableParts', 'hyperlinks'] });
  } catch {
    throw danado();
  }
  const hojas = libro.worksheets.slice(0, MAX_HOJAS);
  const textos: string[] = [];
  let truncado = libro.worksheets.length > hojas.length;
  let espacio = MAX_TEXTO - 200;
  hojas.forEach((hoja, i) => {
    const filas: Fila[] = [];
    hoja.eachRow((fila, numero) => {
      const celdas: Celda[] = [];
      fila.eachCell((celda, columna) => { if (columna <= MAX_COLUMNAS) celdas[columna - 1] = valorExcel(celda.value); });
      filas.push({ numero, celdas: Array.from(celdas, (c) => c ?? null) });
    });
    const tabla = describirTabla(`Hoja «${hoja.name.slice(0, 60)}»${hoja.state && hoja.state !== 'visible' ? ' (oculta)' : ''}`, filas, Math.floor(espacio / (hojas.length - i)));
    espacio -= tabla.texto.length + 2;
    truncado ||= tabla.truncado;
    textos.push(tabla.texto);
  });
  if (libro.worksheets.length > hojas.length) textos.push(`(El libro tiene ${libro.worksheets.length} hojas; solo se leyeron ${hojas.length}.)`);
  return { texto: textos.join('\n\n'), truncado };
}

/** Excel en español suele guardar CSV en windows-1252, y el «texto Unicode» en UTF-16. */
export function decodificar(bytes: Buffer): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes.includes(0)) throw new CatalogoInvalido('Ese tipo de archivo no se puede leer. Envía Excel, CSV, Word, PDF o una imagen.', 415);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function leerCsv(contenido: string): TextoArchivo {
  const declarado = /^sep=(.)\r?\n/i.exec(contenido);
  const texto = declarado ? contenido.slice(declarado[0].length) : contenido;
  const leer = (delimiter: string, to?: number) => parse(texto, { delimiter, to, relax_column_count: true, relax_quotes: true, trim: true }) as string[][];
  try {
    let mejor = declarado?.[1] ?? ';', puntos = 0;
    if (!declarado) for (const separador of [';', '\t', '|', ',']) {
      const anchos = leer(separador, 20).map((fila) => fila.length);
      const iguales = anchos.filter((n) => n > 1 && n === anchos[0]).length;
      if (iguales > puntos) { mejor = separador; puntos = iguales; }
    }
    const filas = leer(mejor).map((celdas, i) => ({ numero: i + 1, celdas: celdas.slice(0, MAX_COLUMNAS).map((c) => c || null) }));
    return describirTabla('Tabla', filas, MAX_TEXTO - 100);
  } catch {
    throw danado();
  }
}

export function recortar(texto: string): TextoArchivo {
  const limpio = texto.split(/\r?\n/).map((linea) => linea.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { texto: limpio.slice(0, MAX_TEXTO), truncado: limpio.length > MAX_TEXTO };
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const entidades = (texto: string) => texto.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (todo, dec, hex, nombre) => {
  if (nombre) return ENTIDADES[nombre.toLowerCase()];
  const codigo = dec ? Number(dec) : parseInt(hex, 16);
  return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : todo;
});

function textoWord(xml: string): string {
  // Los cuadros de texto vienen dos veces; la copia para versiones antiguas se descarta.
  const [inicio, ...resto] = xml.split('<mc:Fallback>');
  const limpio = inicio + resto.map((parte) => { const fin = parte.indexOf('</mc:Fallback>'); return fin < 0 ? parte : parte.slice(fin + 14); }).join('');
  let salida = '', celda = 0;
  for (const [, texto, salto, cierre, bloque] of limpio.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)(?:\s[^<>]*)?\/>|<(\/?)w:(p|tr|tc)(?:\s[^<>]*)?>/g)) {
    if (texto !== undefined) salida += entidades(texto);
    else if (salto) salida += salto === 'tab' || celda ? ' ' : '\n';
    else if (bloque === 'tc') { celda = Math.max(0, celda + (cierre ? -1 : 1)); if (cierre) salida += ' | '; }
    else if (cierre) salida += bloque === 'p' && celda ? ' ' : '\n';
  }
  return salida;
}

export function leerWord(partes: Map<string, Buffer>): TextoArchivo {
  const nombres = [...[...partes.keys()].filter((n) => /^word\/header\d*\.xml$/.test(n)), 'word/document.xml'];
  return recortar(nombres.map((n) => textoWord(partes.get(n)?.toString('utf8') ?? '')).join('\n'));
}
