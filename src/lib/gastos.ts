export const CATEGORIAS_GASTO = [
  { codigo: "ARRIENDO", nombre: "Arriendo" },
  { codigo: "SERVICIOS_BASICOS", nombre: "Servicios básicos e internet" },
  { codigo: "SUELDOS", nombre: "Sueldos y pagos al personal" },
  { codigo: "TRANSPORTE", nombre: "Transporte y combustible" },
  { codigo: "PUBLICIDAD", nombre: "Publicidad" },
  { codigo: "SUMINISTROS", nombre: "Suministros y limpieza" },
  { codigo: "MANTENIMIENTO", nombre: "Mantenimiento y reparaciones" },
  { codigo: "HONORARIOS", nombre: "Honorarios y servicios profesionales" },
  { codigo: "BANCOS", nombre: "Comisiones e intereses bancarios" },
  { codigo: "IMPUESTOS", nombre: "Impuestos, tasas y permisos" },
  { codigo: "OTROS", nombre: "Otros" },
] as const;

export type CategoriaGasto = (typeof CATEGORIAS_GASTO)[number]["codigo"];

export const PAGADO_CON = [
  { codigo: "CAJA", nombre: "Efectivo de mi caja" },
  { codigo: "EFECTIVO", nombre: "Otro efectivo" },
  { codigo: "TRANSFERENCIA", nombre: "Transferencia" },
  { codigo: "TARJETA", nombre: "Tarjeta" },
  { codigo: "PENDIENTE", nombre: "Aún no se paga" },
] as const;

export type PagadoCon = (typeof PAGADO_CON)[number]["codigo"];

export const nombreCategoria = (codigo: string) => CATEGORIAS_GASTO.find((c) => c.codigo === codigo)?.nombre ?? codigo;
export const nombrePago = (codigo: string) => PAGADO_CON.find((p) => p.codigo === codigo)?.nombre ?? codigo;
