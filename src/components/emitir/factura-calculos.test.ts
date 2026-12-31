import { describe, expect, it } from "vitest";
import { codigoPorcentajeIva as codigoEcommerce } from "@/services/sri-api/ecommerce";
import { calcularPosTotals, codigoPorcentajeIva as codigoPos } from "@/services/sri-api/pos";
import { xmlBuilder } from "@/services/sri-api/xml-builder";
import {
  ID_CONSUMIDOR_FINAL,
  NOMBRE_CONSUMIDOR_FINAL,
  TOPE_CONSUMIDOR_FINAL,
  UMBRAL_BANCARIZACION,
  buildFacturaDatos,
  calcTotal,
  codigoIvaDe,
  desgloseFactura,
  propinaDiezPorciento,
  revisarFactura,
  tarifaIva,
  type DetalleItem,
} from "@/components/emitir/factura-calculos";

const base = {
  fechaEmision: "2026-11-06",
  secuencial: "",
  tipoId: "04",
  identificacion: "0704439892001",
  razonSocial: "Comercial Machala S.A.",
  direccion: "Av. Principal",
  email: "correo@empresa.com",
  formaPago: "20",
  plazo: 0,
  propina: 0,
};

const dosLineas: DetalleItem[] = [
  { codigoPrincipal: "SRV-01", descripcion: "Asesoría contable mensual", cantidad: 1, precioUnitario: 100, descuento: 10, iva: "4" },
  { codigoPrincipal: "SRV-02", descripcion: "Trámite sin IVA", cantidad: 2, precioUnitario: 25, descuento: 0, iva: "0" },
];

/** Copia literal del armado anterior, para comparar el contrato. */
function legacyBuild(detalles: DetalleItem[], extra: Partial<typeof base> = {}) {
  const input = { ...base, ...extra, detalles };
  const COD_IVA = [
    { value: "4", tarifa: 15 },
    { value: "5", tarifa: 5 },
    { value: "0", tarifa: 0 },
    { value: "6", tarifa: 0 },
    { value: "7", tarifa: 0 },
  ];
  let sinImp = 0;
  let desc = 0;
  let total = 0;
  for (const d of detalles) {
    const bruto = d.cantidad * d.precioUnitario;
    sinImp += bruto - d.descuento;
    desc += d.descuento;
    const iva = COD_IVA.find((i) => i.value === d.iva)?.tarifa || 0;
    total += (bruto - d.descuento) * (1 + iva / 100);
  }
  const totales = {
    sinImp: Number(sinImp.toFixed(2)),
    desc: Number(desc.toFixed(2)),
    total: Number(total.toFixed(2)),
  };
  const impuestoMap = new Map<string, { codigo: string; codigoPorcentaje: string; baseImponible: number; tarifa: number; valor: number }>();
  for (const d of detalles) {
    const baseI = d.cantidad * d.precioUnitario - d.descuento;
    const iva = COD_IVA.find((i) => i.value === d.iva);
    if (!impuestoMap.has(d.iva)) {
      impuestoMap.set(d.iva, { codigo: "2", codigoPorcentaje: d.iva, baseImponible: 0, tarifa: iva?.tarifa || 0, valor: 0 });
    }
    const entry = impuestoMap.get(d.iva)!;
    entry.baseImponible += baseI;
    entry.valor += (baseI * (iva?.tarifa || 0)) / 100;
  }
  const totalConImpuestos = Array.from(impuestoMap.values()).map((entry) => ({
    ...entry,
    baseImponible: Number(entry.baseImponible.toFixed(2)),
    valor: Number(entry.valor.toFixed(2)),
  }));
  return {
    fechaEmision: input.fechaEmision,
    secuencial: input.secuencial || undefined,
    tipoIdentificacionComprador: input.tipoId,
    identificacionComprador: input.identificacion,
    razonSocialComprador: input.razonSocial,
    direccionComprador: input.direccion || undefined,
    emailComprador: input.email || undefined,
    totalSinImpuestos: totales.sinImp,
    totalDescuento: totales.desc,
    importeTotal: totales.total,
    propina: input.propina || undefined,
    totalConImpuestos,
    pagos: [{ formaPago: input.formaPago, total: totales.total, ...(input.plazo > 0 ? { plazo: input.plazo, unidadTiempo: "dias" } : {}) }],
    detalles: detalles.map((d) => ({
      codigoPrincipal: d.codigoPrincipal,
      descripcion: d.descripcion,
      cantidad: d.cantidad,
      precioUnitario: d.precioUnitario,
      descuento: d.descuento,
      precioTotalSinImpuesto: d.cantidad * d.precioUnitario - d.descuento,
      impuestos: [{
        codigo: "2",
        codigoPorcentaje: d.iva,
        tarifa: COD_IVA.find((i) => i.value === d.iva)?.tarifa || 0,
        baseImponible: d.cantidad * d.precioUnitario - d.descuento,
        valor: ((d.cantidad * d.precioUnitario - d.descuento) * (COD_IVA.find((i) => i.value === d.iva)?.tarifa || 0)) / 100,
      }],
    })),
  };
}

describe("payload de factura", () => {
  it("coincide al centavo con el armado anterior: IVA 15% y 0%, con descuento", () => {
    const actual = buildFacturaDatos({ ...base, detalles: dosLineas });
    const anterior = legacyBuild(dosLineas);
    expect(JSON.parse(JSON.stringify(actual))).toEqual(JSON.parse(JSON.stringify(anterior)));
    expect(actual.importeTotal).toBe(153.5);
    expect(actual.totalSinImpuestos).toBe(140);
    expect(actual.totalDescuento).toBe(10);
    expect(actual.totalConImpuestos).toEqual([
      { codigo: "2", codigoPorcentaje: "4", baseImponible: 90, tarifa: 15, valor: 13.5 },
      { codigo: "2", codigoPorcentaje: "0", baseImponible: 50, tarifa: 0, valor: 0 },
    ]);
    expect(actual.pagos).toEqual([{ formaPago: "20", total: 153.5 }]);
    expect(actual.secuencial).toBeUndefined();
    expect(actual.propina).toBeUndefined();
  });

  it("la propina se suma al importe total y al pago, como pide el SRI", () => {
    const propina = propinaDiezPorciento(calcTotal(dosLineas).sinImp);
    expect(propina).toBe(14);
    const actual = buildFacturaDatos({ ...base, detalles: dosLineas, propina });
    expect(actual.importeTotal).toBe(167.5);
    expect(actual.propina).toBe(14);
    expect(actual.pagos[0].total).toBe(167.5);
    expect(actual.totalSinImpuestos).toBe(140);
    const vista = desgloseFactura(dosLineas, propina);
    expect(vista.total).toBe(actual.importeTotal);
    expect(vista.iva15).toBe(13.5);
    expect(vista.subtotal0).toBe(50);
    expect(vista.propina).toBe(14);
  });

  it("cuadra al centavo con facturas autorizadas por el SRI que llevan propina", () => {
    const una = (precioUnitario: number, iva: string) => [{ ...dosLineas[0], cantidad: 1, precioUnitario, descuento: 0, iva }];
    expect(buildFacturaDatos({ ...base, detalles: una(44.59, "4"), propina: 4.46 }).importeTotal).toBe(55.74);
    expect(buildFacturaDatos({ ...base, detalles: una(191.6, "0"), propina: 19.16 }).importeTotal).toBe(210.76);
  });

  it("con propina, el XML y el punto de venta dan el mismo total", () => {
    for (let centavos = 1; centavos <= 1500; centavos += 7) {
      const linea = { ...dosLineas[0], cantidad: 3, precioUnitario: centavos / 100, descuento: 0, iva: "4" };
      const propina = propinaDiezPorciento(calcTotal([linea]).sinImp);
      const ticket = calcularPosTotals([{ codigo: "A", descripcion: "A", cantidad: 3, precioUnitario: centavos / 100, ivaPorcentaje: 15 }], 0, propina);
      expect(desgloseFactura([linea], propina).total, `${centavos}`).toBe(ticket.total);
    }
    const datos = buildFacturaDatos({ ...base, detalles: dosLineas, propina: 14 });
    const xml = xmlBuilder.buildFactura({ infoTributaria: {}, infoFactura: datos, detalles: datos.detalles } as never);
    expect(xml).toMatch(/<propina>14\.00<\/propina>\s*<importeTotal>167\.50<\/importeTotal>/);
    expect(xml).toMatch(/<pago>[\s\S]*<total>167\.50<\/total>/);
  });

  it("usa los códigos de IVA de la tabla 17 del SRI en todas las emisiones", () => {
    for (const [tarifa, codigo] of [[15, "4"], [5, "5"], [0, "0"]] as const) {
      expect(codigoIvaDe(tarifa)).toBe(codigo);
      expect(tarifaIva(codigo)).toBe(tarifa);
      expect(codigoPos(tarifa)).toBe(codigo);
      expect(codigoEcommerce(tarifa)).toBe(codigo);
    }
    const datos = buildFacturaDatos({ ...base, detalles: [{ ...dosLineas[0], iva: "4" }, { ...dosLineas[1], iva: "5" }] });
    const xml = xmlBuilder.buildFactura({ infoTributaria: {}, infoFactura: datos, detalles: datos.detalles } as never);
    expect([...xml.matchAll(/<codigoPorcentaje>(\d+)<\/codigoPorcentaje>/g)].map((m) => m[1])).toEqual(["4", "5", "4", "5"]);
  });

  it("el tope de consumidor final cuenta la propina", () => {
    const revisar = (propina: number) => revisarFactura({
      emisorRuc: "1790012345001", fechaEmision: "2026-07-24", ambiente: "1", tipoId: "07",
      identificacion: "9999999999999", razonSocial: "CONSUMIDOR FINAL", formaPago: "01", propina,
      detalles: [{ ...dosLineas[0], cantidad: 1, precioUnitario: 48, descuento: 0, iva: "0" }],
    });
    expect(revisar(2).consumidorFinalExcedido).toBe(false);
    expect(revisar(2.01).consumidorFinalExcedido).toBe(true);
  });

  it("el plazo a crédito se agrega al pago con los mismos campos", () => {
    const actual = buildFacturaDatos({ ...base, detalles: dosLineas, plazo: 30 });
    const anterior = legacyBuild(dosLineas, { plazo: 30 });
    expect(JSON.parse(JSON.stringify(actual))).toEqual(JSON.parse(JSON.stringify(anterior)));
    expect(actual.pagos[0]).toEqual({ formaPago: "20", total: 153.5, plazo: 30, unidadTiempo: "dias" });
  });
});

describe("reglas de la pantalla", () => {
  const listo = {
    emisorRuc: "0704439892001",
    fechaEmision: "2026-11-06",
    ambiente: "1",
    tipoId: "04",
    identificacion: "0704439892001",
    razonSocial: "Comercial Machala S.A.",
    formaPago: "01",
  };

  it("bloquea consumidor final por encima del tope y deja pasar el tope exacto", () => {
    const dentro: DetalleItem[] = [
      { codigoPrincipal: "A", descripcion: "Servicio", cantidad: 1, precioUnitario: TOPE_CONSUMIDOR_FINAL, descuento: 0, iva: "0" },
    ];
    const fuera: DetalleItem[] = [
      { codigoPrincipal: "A", descripcion: "Servicio", cantidad: 1, precioUnitario: TOPE_CONSUMIDOR_FINAL + 0.01, descuento: 0, iva: "0" },
    ];
    const ok = revisarFactura({
      ...listo,
      tipoId: "07",
      identificacion: ID_CONSUMIDOR_FINAL,
      razonSocial: NOMBRE_CONSUMIDOR_FINAL,
      detalles: dentro,
    });
    const bloqueado = revisarFactura({
      ...listo,
      tipoId: "07",
      identificacion: ID_CONSUMIDOR_FINAL,
      razonSocial: NOMBRE_CONSUMIDOR_FINAL,
      detalles: fuera,
    });
    expect(ok.puedeEmitir).toBe(true);
    expect(ok.consumidorFinalExcedido).toBe(false);
    expect(bloqueado.puedeEmitir).toBe(false);
    expect(bloqueado.consumidorFinalExcedido).toBe(true);
    expect(calcTotal(fuera).total).toBe(50.01);
  });

  it("el total cuadra con el IVA redondeado y con el punto de venta", () => {
    const linea = (precioUnitario: number, iva: string, cantidad = 1): DetalleItem => ({ codigoPrincipal: "A", descripcion: "A", cantidad, precioUnitario, descuento: 0, iva });
    expect(calcTotal([linea(12.5, "4")])).toEqual({ sinImp: 12.5, desc: 0, conIVA: 1.88, total: 14.38 });
    for (let centavos = 1; centavos <= 3000; centavos++) {
      const lineas = [linea(centavos / 100, "4"), linea(centavos / 70, "5", 3), linea(1.111111, "0")];
      const { total, conIVA } = calcTotal(lineas);
      const ticket = calcularPosTotals(lineas.map((l) => ({ codigo: "A", descripcion: "A", cantidad: l.cantidad, precioUnitario: l.precioUnitario, ivaPorcentaje: { "4": 15, "5": 5, "0": 0 }[l.iva] ?? 0 })));
      expect(total, `${centavos}`).toBe(ticket.total);
      expect(conIVA, `${centavos}`).toBe(ticket.totalIVA);
    }
  });

  it("advierte bancarización desde el umbral en efectivo y no bloquea", () => {
    const lineas: DetalleItem[] = [
      { codigoPrincipal: "A", descripcion: "Servicio", cantidad: 1, precioUnitario: UMBRAL_BANCARIZACION, descuento: 0, iva: "0" },
    ];
    const revision = revisarFactura({ ...listo, formaPago: "01", detalles: lineas });
    expect(revision.advertenciaBancarizacion).toBe(true);
    expect(revision.puedeEmitir).toBe(true);
    const transferencia = revisarFactura({ ...listo, formaPago: "20", detalles: lineas });
    expect(transferencia.advertenciaBancarizacion).toBe(false);
  });

  it("agregar y quitar líneas cambia el desglose y exige producto de inventario", () => {
    const una = dosLineas.slice(0, 1);
    expect(desgloseFactura(una, 0).total).toBe(103.5);
    expect(desgloseFactura(dosLineas, 0).total).toBe(153.5);
    const sinCodigo = revisarFactura({
      ...listo,
      formaPago: "20",
      detalles: [{ ...dosLineas[0], codigoPrincipal: "" }],
    });
    expect(sinCodigo.productos).toBe(false);
    expect(sinCodigo.puedeEmitir).toBe(false);
  });

  it("ignora la fila vacía de carga y sigue permitiendo emitir", () => {
    const vacia: DetalleItem = { codigoPrincipal: "", descripcion: "", cantidad: 1, precioUnitario: 0, descuento: 0, iva: "4" };
    const revision = revisarFactura({
      ...listo,
      formaPago: "20",
      detalles: [...dosLineas, vacia],
    });
    expect(revision.productos).toBe(true);
    expect(revision.puedeEmitir).toBe(true);
    expect(buildFacturaDatos({
      fechaEmision: listo.fechaEmision,
      secuencial: "",
      tipoId: listo.tipoId,
      identificacion: listo.identificacion,
      razonSocial: listo.razonSocial,
      direccion: "",
      email: "",
      detalles: [...dosLineas, vacia],
      propina: 0,
      formaPago: "20",
      plazo: 0,
    }).detalles).toHaveLength(2);
  });

  it("manda las observaciones al pie de la factura y las omite si están vacías", () => {
    const conNota = buildFacturaDatos({ ...base, detalles: dosLineas, observaciones: "  Entrega en bodega  " });
    expect(conNota.infoAdicional).toEqual([{ nombre: "Observaciones", valor: "Entrega en bodega" }]);
    const sinNota = buildFacturaDatos({ ...base, detalles: dosLineas });
    expect(sinNota.infoAdicional).toBeUndefined();
  });

  it("manda la descripción adicional al XML SRI y la omite si está vacía", () => {
    const conNota = buildFacturaDatos({
      ...base,
      detalles: [{ ...dosLineas[0], descripcionAdicional: "  Honorarios marzo 2026  " }],
    });
    expect(conNota.detalles[0].detallesAdicionales).toEqual([
      { nombre: "Adicional", valor: "Honorarios marzo 2026" },
    ]);
    const sinNota = buildFacturaDatos({ ...base, detalles: dosLineas });
    expect(sinNota.detalles[0].detallesAdicionales).toBeUndefined();
  });
});
