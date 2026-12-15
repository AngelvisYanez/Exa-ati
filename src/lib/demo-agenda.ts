export const DEMO_TIME_ZONE = "America/Guayaquil";

const localParts = new Intl.DateTimeFormat("sv-SE", {
  timeZone: DEMO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dateFormat = new Intl.DateTimeFormat("es-EC", {
  timeZone: DEMO_TIME_ZONE,
  dateStyle: "full",
});
const timeFormat = new Intl.DateTimeFormat("es-EC", {
  timeZone: DEMO_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const monthFormat = new Intl.DateTimeFormat("es-EC", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

export function demoLocalInput(inicio: number) {
  return localParts.format(inicio).replace(" ", "T");
}

export function demoLocalDate(inicio: number) {
  return demoLocalInput(inicio).slice(0, 10);
}

export function currentDemoDate() {
  return demoLocalDate(Date.now());
}

export function demoDateLabel(inicio: number) {
  return dateFormat.format(inicio);
}

export function demoTimeLabel(inicio: number) {
  return timeFormat.format(inicio);
}

export function demoStart(local: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const timestamp = Date.parse(`${local}:00-05:00`);
  return Number.isFinite(timestamp) && demoLocalInput(timestamp) === local ? timestamp : null;
}

export function shiftDemoMonth(month: string, offset: number) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

export function demoMonthLabel(month: string) {
  return monthFormat.format(new Date(`${month}-01T00:00:00Z`));
}

export type DemoHorario = {
  id: string;
  inicio: number;
  disponibles: number;
};

export type DemoSesion = DemoHorario & {
  cupos: number;
  reservados: number;
  enlace: string;
  abierta: boolean;
};

export type DemoCorreoEstado = "pendiente" | "enviado" | "fallido";

export type DemoConfirmacion = {
  codigo: string;
  inicio: number;
  correoEstado: DemoCorreoEstado;
};

export type DemoAsistente = {
  codigo: string;
  nombre: string;
  email: string;
  telefono: string;
  correoEstado: DemoCorreoEstado;
};
