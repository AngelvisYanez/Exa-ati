import { describe, expect, it } from "vitest";
import { demoLocalDate, demoLocalInput, demoStart, shiftDemoMonth } from "@/lib/demo-agenda";
import { reservaDemoSchema, sesionDemoSchema } from "@/lib/schemas/demo-agenda";

describe("agenda de demos", () => {
  it("usa el mes de Ecuador continental en el cambio de año UTC", () => {
    expect(demoLocalDate(Date.parse("2027-01-01T04:59:00Z"))).toBe("2026-12-31");
    expect(demoLocalDate(Date.parse("2027-01-01T05:00:00Z"))).toBe("2027-01-01");
    expect(shiftDemoMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftDemoMonth("2027-01", -1)).toBe("2026-12");
  });

  it("convierte una hora local a UTC y rechaza fechas que se normalizarían", () => {
    const start = demoStart("2028-02-29T19:30");
    expect(start).toBe(Date.parse("2028-03-01T00:30:00Z"));
    expect(demoLocalInput(start!)).toBe("2028-02-29T19:30");
    expect(demoStart("2027-02-29T19:30")).toBeNull();
    expect(demoStart("2028-02-29T24:00")).toBeNull();
  });

  it("valida el enlace y solo acepta sesiones que se pueden mostrar en la agenda", () => {
    const sesion = { inicio: "2027-02-01T10:00", cupos: 5, enlace: "https://meet.example.test/exa", abierta: true };
    expect(sesionDemoSchema.safeParse(sesion).success).toBe(true);
    expect(sesionDemoSchema.safeParse({ ...sesion, inicio: "2100-02-01T10:00" }).success).toBe(false);
    expect(sesionDemoSchema.safeParse({ ...sesion, enlace: "http://meet.example.test" }).success).toBe(false);
    expect(sesionDemoSchema.safeParse({ ...sesion, enlace: "https://user:password@meet.example.test/" }).success).toBe(false);
  });

  it("requiere un teléfono realista y una clave de reintento válida", () => {
    const reserva = {
      nombre: "Ana de prueba",
      email: "ana@example.test",
      telefono: "+593 99 123 4567",
      sesionId: "00000000-0000-4000-8000-000000000001",
      solicitudId: "00000000-0000-4000-8000-000000000002",
    };
    expect(reservaDemoSchema.safeParse(reserva).success).toBe(true);
    expect(reservaDemoSchema.safeParse({ ...reserva, telefono: "+() -- ()" }).success).toBe(false);
    expect(reservaDemoSchema.safeParse({ ...reserva, solicitudId: undefined }).success).toBe(false);
  });
});
