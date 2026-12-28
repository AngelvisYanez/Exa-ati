/** Diferencia admitida entre la suma de las líneas y el total sin IVA, por redondeos del proveedor. */
export const toleranciaLineas = (lineas: number) => 0.02 + 0.01 * lineas;
