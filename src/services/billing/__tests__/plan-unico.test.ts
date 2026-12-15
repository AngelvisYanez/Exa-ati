import { describe, expect, it } from "vitest";
import { PLANES_ATI, PLAN_UNICO, desglosePlanUnico, purchaseHref, trialRegistrationHref } from "@/lib/plan-unico";
import { getPlan } from "@/lib/plans";
import { vigenciaPlanUnico } from "../plan-unico";

describe("Plan único EXA ATI", () => {
  it.each([
    [PLAN_UNICO.mensualCentavos, 225, 1724],
    [PLAN_UNICO.anualCentavos, 2249, 17239],
    [PLAN_UNICO.rucCentavos, 120, 919],
  ])("suma IVA al precio base de %i centavos", (base, tax, amount) => {
    expect(desglosePlanUnico(base)).toEqual({ amount, amountWithoutTax: 0, amountWithTax: base, tax });
  });

  it("mantiene los módulos y la modalidad anual de la oferta", () => {
    const plan = getPlan(PLAN_UNICO.codigo);
    expect(plan.maxEmpresas).toBe(1);
    expect(plan.modulos).toEqual(expect.arrayContaining(["emitir", "pos", "inventario", "guias-remision", "chat"]));
    expect(plan.modulos.filter((modulo) => ["comprobantes", "declaraciones", "contabilidad", "nomina", "auditoria-ia"].includes(modulo))).toEqual([]);
    expect(trialRegistrationHref("anual")).toBe("/registro?periodo=anual");
    expect(purchaseHref("anual", "ati-total")).toBe("/comprar?periodo=anual&plan=ati-total");
  });

  it("renueva desde la vigencia en curso y ajusta el último día de meses cortos", () => {
    const now = new Date("2027-01-15T09:30:00Z");
    expect(vigenciaPlanUnico("mensual", "2027-01-31T09:30:00Z", now).toISOString()).toBe("2027-02-28T09:30:00.000Z");
    expect(vigenciaPlanUnico("anual", "2027-01-01T00:00:00Z", now).toISOString()).toBe("2028-01-15T09:30:00.000Z");
  });
});

describe("Planes ATI publicados", () => {
  it.each([
    [PLANES_ATI[0], 30, 0, 1139, 11385],
    [PLANES_ATI[1], 100, 100, 1829, 18285],
    [PLANES_ATI[2], 200, 300, 2634, 26335],
  ] as const)("publica los cupos y el precio con IVA de $nombre", (plan, documentos, whatsapp, mensual, anual) => {
    expect(plan.documentos).toBe(documentos);
    expect(plan.whatsapp).toBe(whatsapp);
    expect(desglosePlanUnico(plan.mensualCentavos).amount).toBe(mensual);
    expect(desglosePlanUnico(plan.anualCentavos).amount).toBe(anual);
    expect(getPlan(plan.codigo).modulos).toEqual(expect.arrayContaining(["comprobantes", "control-tributario", "pos", "chat"]));
    expect(trialRegistrationHref("anual", plan.codigo)).toBe(`/registro?periodo=anual&plan=${plan.codigo}`);
  });
});
