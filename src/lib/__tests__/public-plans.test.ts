import { describe, expect, it } from "vitest";
import { FALLBACK_PLANS, getPlan, getPlanPrice, SYSTEM_PLAN_CODES } from "../plans";
import { recommendPlan, toPublicPlan } from "../public-plans";

const basePlans = SYSTEM_PLAN_CODES.map((code) => toPublicPlan(getPlan(code)));

describe("recomendación de planes públicos", () => {
  it.each([
    [1, "ati-basico"],
    [3, "contador"],
    [5, "despacho"],
  ])("elige el plan adecuado para %i empresas", (companies, code) => {
    expect(recommendPlan(basePlans, companies, [], "mensual")?.codigo).toBe(code);
  });

  it("exige cupo y todas las funciones elegidas", () => {
    expect(recommendPlan(basePlans, 1, ["nomina"], "mensual")?.codigo).toBe("despacho");
    expect(recommendPlan(basePlans, 4, ["contabilidad", "sri-ats"], "mensual")?.codigo).toBe("despacho");
    expect(recommendPlan(basePlans, 6, [], "anual")).toBeUndefined();
    expect(recommendPlan([], 1, [], "mensual")).toBeUndefined();
  });

  it("refleja el cupo y los módulos del catálogo publicado", () => {
    const custom = {
      ...FALLBACK_PLANS.contador,
      codigo: "estudio",
      maxEmpresas: 7,
      precioMensual: 30,
      modulos: ["emitir", "declaraciones"],
    };
    const published = toPublicPlan(custom);
    expect(published.funciones).toEqual(["facturacion"]);
    expect(recommendPlan([...basePlans, published], 7, ["facturacion"], "mensual")).toBe(published);
    expect(recommendPlan([published], 1, ["facturacion", "sri-ats"], "mensual")).toBeUndefined();
    expect(toPublicPlan({ ...custom, modulos: [...custom.modulos, "comprobantes"] }).funciones)
      .toEqual(["facturacion", "sri-ats"]);
  });

  it("usa el precio del período y conserva el orden del catálogo si hay empate", () => {
    const first = { ...basePlans[0], codigo: "primero", precioMensual: 20, precioAnual: null };
    const samePrice = { ...first, codigo: "segundo" };
    const betterAnnual = { ...first, codigo: "anual", precioMensual: 30, precioAnual: 150.25 };
    const unavailable = { ...first, codigo: "sin-anual", precioAnual: 0 };
    const plans = [first, samePrice, betterAnnual, unavailable];

    expect(getPlanPrice(first, "anual")).toBe(200);
    expect(getPlanPrice(betterAnnual, "anual")).toBe(150.25);
    expect(recommendPlan(plans, 1, [], "mensual")).toBe(first);
    expect(recommendPlan(plans, 1, [], "anual")).toBe(betterAnnual);
  });
});
