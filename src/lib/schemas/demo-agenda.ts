import { z } from "zod";
import { demoStart } from "@/lib/demo-agenda";
import { leadSchema } from "@/lib/schemas/leads";

export const mesDemoSchema = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const demoIdSchema = z.uuid();

export const reservaDemoSchema = leadSchema.pick({
  nombre: true,
  email: true,
}).extend({
  telefono: leadSchema.shape.telefono.refine((value) => value.replace(/\D/g, "").length >= 7, "Indica un teléfono válido"),
  sesionId: demoIdSchema,
  solicitudId: demoIdSchema,
});

export const sesionDemoSchema = z.object({
  inicio: z.string().refine(
    (inicio) => mesDemoSchema.safeParse(inicio.slice(0, 7)).success && demoStart(inicio) !== null,
    "Indica una fecha y hora válidas",
  ),
  cupos: z.number().int().min(1).max(1000),
  enlace: z.string().trim().max(2048).url().refine((value) => {
    if (!value.startsWith("https://") || /[\u0000-\u0020\u007f]/.test(value)) return false;
    try {
      const url = new URL(value);
      return !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Ingresa un enlace HTTPS válido"),
  abierta: z.boolean(),
});

export const editarDemoSchema = z.union([
  sesionDemoSchema.extend({ id: demoIdSchema }).strict(),
  z.object({ id: demoIdSchema, abierta: z.boolean() }).strict(),
]);
