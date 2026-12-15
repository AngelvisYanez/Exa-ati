import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { db } from "@/services/sri-api/db";
import { getMailTransporter, smtpConfigured } from "@/services/email/templates";
import {
  demoDateLabel,
  demoStart,
  demoTimeLabel,
  shiftDemoMonth,
  type DemoAsistente,
  type DemoConfirmacion,
  type DemoCorreoEstado,
  type DemoHorario,
  type DemoSesion,
} from "@/lib/demo-agenda";
import type { editarDemoSchema, reservaDemoSchema, sesionDemoSchema } from "@/lib/schemas/demo-agenda";

type SesionInput = z.infer<typeof sesionDemoSchema>;
type SesionEdit = z.infer<typeof editarDemoSchema>;
type ReservaInput = z.infer<typeof reservaDemoSchema>;

type SesionRow = {
  id: string;
  inicio_ms: number | string;
  cupos: number;
  abierta: boolean | number;
  enlace: string;
};
type CountRow = { reservados: number | string };
type ReservaRow = {
  id: string;
  solicitud_id: string;
  nombre: string;
  email: string;
  telefono: string;
  correo_estado: DemoCorreoEstado;
};

type DemoQuery = <T>(sql: string, params: (string | number | boolean)[]) => Promise<T[]>;

export class DemoAgendaError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function withDemoTransaction<T>(run: (query: DemoQuery) => Promise<T>) {
  return db.transaction(async (client) => {
    const query: DemoQuery = async (sql, params) => {
      if (process.env.DATABASE_URL) {
        const result = await client.query(sql, params);
        return result.rows;
      }
      const [rows] = await client.execute(sql.replace(/\$\d+/g, "?"), params);
      return rows;
    };
    return run(query);
  });
}

function monthBounds(month: string) {
  return [
    demoStart(`${month}-01T00:00`)!,
    demoStart(`${shiftDemoMonth(month, 1)}-01T00:00`)!,
  ];
}

const COUNT_RESERVAS = "(SELECT COUNT(*) FROM demo_reservas r WHERE r.sesion_id = s.id)";

export async function listDemoHorarios(month: string): Promise<DemoHorario[]> {
  const [start, end] = monthBounds(month);
  const rows = await db.queryAll<Pick<SesionRow, "id" | "inicio_ms" | "cupos"> & CountRow>(
    `SELECT s.id, s.inicio_ms, s.cupos, ${COUNT_RESERVAS} AS reservados
     FROM demo_sesiones s
     WHERE s.abierta = true AND s.inicio_ms >= $1 AND s.inicio_ms < $2 AND s.inicio_ms > $3
     ORDER BY s.inicio_ms`,
    [start, end, Date.now()],
  );
  return rows.map((s) => ({
    id: s.id,
    inicio: Number(s.inicio_ms),
    disponibles: s.cupos - Number(s.reservados),
  }));
}

export async function listDemoSesiones(month: string): Promise<DemoSesion[]> {
  const rows = await db.queryAll<SesionRow & CountRow>(
    `SELECT s.id, s.inicio_ms, s.cupos, s.abierta, s.enlace, ${COUNT_RESERVAS} AS reservados
     FROM demo_sesiones s WHERE s.inicio_ms >= $1 AND s.inicio_ms < $2 ORDER BY s.inicio_ms`,
    monthBounds(month),
  );
  return rows.map((s) => ({
    id: s.id,
    inicio: Number(s.inicio_ms),
    cupos: s.cupos,
    reservados: Number(s.reservados),
    disponibles: s.cupos - Number(s.reservados),
    enlace: s.enlace,
    abierta: Boolean(s.abierta),
  }));
}

export async function listDemoAsistentes(id: string): Promise<DemoAsistente[]> {
  const rows = await db.queryAll<Omit<ReservaRow, "solicitud_id">>(
    `SELECT id, nombre, email, telefono, correo_estado FROM demo_reservas
     WHERE sesion_id = $1 ORDER BY creada_ms, id`,
    [id],
  );
  return rows.map((r) => ({
    codigo: r.id,
    nombre: r.nombre,
    email: r.email,
    telefono: r.telefono,
    correoEstado: r.correo_estado,
  }));
}

function checkFuture(inicio: number) {
  if (inicio <= Date.now()) {
    throw new DemoAgendaError(400, "fecha_pasada", "La sesión debe comenzar en el futuro.");
  }
}

function checkUniqueStart(error: unknown): never {
  const code = (error as { code?: string } | null)?.code;
  if (code === "23505" || code === "ER_DUP_ENTRY") {
    throw new DemoAgendaError(409, "horario_duplicado", "Ya existe una sesión a esa fecha y hora.");
  }
  throw error;
}

export async function createDemoSesion(input: SesionInput) {
  const inicio = demoStart(input.inicio)!;
  checkFuture(inicio);
  const id = randomUUID();
  try {
    await db.query(
      "INSERT INTO demo_sesiones (id, inicio_ms, cupos, enlace, abierta) VALUES ($1, $2, $3, $4, $5)",
      [id, inicio, input.cupos, input.enlace, input.abierta],
    );
  } catch (error) {
    checkUniqueStart(error);
  }
  return id;
}

// Booking and administrative edits both lock the session before reading its reservations.
async function lockDemoSesion(query: DemoQuery, id: string) {
  const [sesion] = await query<SesionRow>(
    "SELECT id, inicio_ms, cupos, enlace, abierta FROM demo_sesiones WHERE id = $1 FOR UPDATE",
    [id],
  );
  return sesion;
}

async function countDemoReservas(query: DemoQuery, id: string) {
  const [count] = await query<CountRow>(
    "SELECT COUNT(*) AS reservados FROM demo_reservas WHERE sesion_id = $1",
    [id],
  );
  return Number(count.reservados);
}

export async function updateDemoSesion(input: SesionEdit) {
  try {
    await withDemoTransaction(async (query) => {
      const sesion = await lockDemoSesion(query, input.id);
      if (!sesion) throw new DemoAgendaError(404, "sesion_ausente", "No se encontró la sesión.");

      if (!("inicio" in input)) {
        if (input.abierta) checkFuture(Number(sesion.inicio_ms));
        await query("UPDATE demo_sesiones SET abierta = $1 WHERE id = $2", [input.abierta, input.id]);
        return;
      }

      const inicio = demoStart(input.inicio)!;
      if (inicio !== Number(sesion.inicio_ms) || (input.abierta && !sesion.abierta)) checkFuture(inicio);
      const reservados = await countDemoReservas(query, input.id);
      if (reservados > 0 && (inicio !== Number(sesion.inicio_ms) || input.enlace !== sesion.enlace)) {
        throw new DemoAgendaError(409, "sesion_reservada", "La fecha, la hora y el enlace ya se confirmaron a los asistentes.");
      }
      if (input.cupos < reservados) {
        throw new DemoAgendaError(409, "cupos_reservados", `Hay ${reservados} cupos reservados.`);
      }
      await query(
        "UPDATE demo_sesiones SET inicio_ms = $1, cupos = $2, enlace = $3, abierta = $4 WHERE id = $5",
        [inicio, input.cupos, input.enlace, input.abierta, input.id],
      );
    });
  } catch (error) {
    checkUniqueStart(error);
  }
}

export async function reservarDemo(input: ReservaInput) {
  const email = input.email.toLowerCase();
  return withDemoTransaction(async (query) => {
    const sesion = await lockDemoSesion(query, input.sesionId);
    if (!sesion) {
      throw new DemoAgendaError(409, "horario_no_disponible", "Este horario ya no está disponible.");
    }
    const inicio = Number(sesion.inicio_ms);
    const [replay] = await query<ReservaRow>(
      `SELECT id, solicitud_id, nombre, email, telefono, correo_estado
       FROM demo_reservas WHERE sesion_id = $1 AND solicitud_id = $2`,
      [input.sesionId, input.solicitudId],
    );
    if (replay) {
      if (replay.email !== email || replay.nombre !== input.nombre || replay.telefono !== input.telefono) {
        throw new DemoAgendaError(409, "solicitud_reutilizada", "Los datos de esta solicitud cambiaron. Vuelve a enviarla.");
      }
      return {
        confirmacion: { codigo: replay.id, inicio, correoEstado: replay.correo_estado } satisfies DemoConfirmacion,
        enlace: null,
      };
    }

    const [duplicada] = await query<{ id: string }>(
      "SELECT id FROM demo_reservas WHERE sesion_id = $1 AND email = $2",
      [input.sesionId, email],
    );
    if (duplicada) throw new DemoAgendaError(409, "reserva_existente", "Este correo ya tiene un cupo en la sesión.");
    if (!sesion.abierta || inicio <= Date.now() || await countDemoReservas(query, sesion.id) >= sesion.cupos) {
      throw new DemoAgendaError(409, "horario_no_disponible", "Este horario ya no tiene cupos. Elige otro para continuar.");
    }

    const codigo = randomUUID();
    await query(
      `INSERT INTO demo_reservas (id, sesion_id, solicitud_id, nombre, email, telefono, correo_estado, creada_ms)
       VALUES ($1, $2, $3, $4, $5, $6, 'pendiente', $7)`,
      [codigo, sesion.id, input.solicitudId, input.nombre, email, input.telefono, Date.now()],
    );
    return {
      confirmacion: { codigo, inicio, correoEstado: "pendiente" } satisfies DemoConfirmacion,
      enlace: sesion.enlace,
    };
  });
}

export async function enviarConfirmacionDemo(
  input: ReservaInput,
  confirmacion: DemoConfirmacion,
  enlace: string,
): Promise<DemoCorreoEstado> {
  let estado: DemoCorreoEstado = "fallido";
  if (smtpConfigured()) {
    try {
      const transport = await getMailTransporter({
        connectionTimeout: 10_000,
        greetingTimeout: 5_000,
        socketTimeout: 10_000,
        dnsTimeout: 5_000,
      });
      await transport.sendMail({
        to: { name: "", address: input.email.toLowerCase() },
        subject: "Tu reserva para la demo de EXA ATI",
        text: [
          `Hola, ${input.nombre}.`,
          "Tu cupo para la demostración en vivo de EXA ATI está confirmado.",
          `${demoDateLabel(confirmacion.inicio)} a las ${demoTimeLabel(confirmacion.inicio)} (hora de Ecuador continental).`,
          `Enlace de la sesión: ${enlace}`,
          `Código de reserva: ${confirmacion.codigo}`,
        ].join("\n\n"),
      });
      estado = "enviado";
    } catch {
      console.warn("[demo-agenda] No se pudo enviar el correo de confirmación.");
    }
  }
  try {
    await db.query("UPDATE demo_reservas SET correo_estado = $1 WHERE id = $2", [estado, confirmacion.codigo]);
  } catch {
    console.warn("[demo-agenda] No se pudo registrar el resultado del correo.");
  }
  return estado;
}
