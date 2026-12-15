"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  demoDateLabel, demoLocalDate, demoMonthLabel, demoTimeLabel, shiftDemoMonth,
  type DemoConfirmacion, type DemoHorario,
} from "@/lib/demo-agenda";

const weekdays = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const contactFields = [
  { name: "nombre", label: "Nombre completo", type: "text", autoComplete: "name", max: 120 },
  { name: "email", label: "Correo electrónico", type: "email", autoComplete: "email", max: 255 },
  { name: "telefono", label: "Teléfono", type: "tel", autoComplete: "tel", max: 20 },
] as const;
type ContactField = (typeof contactFields)[number]["name"];

const secondaryButton = "inline-flex size-10 items-center justify-center rounded-xl border border-[#e8ddd6] bg-white text-brand-gray-800 hover:bg-[#f5f2ee] disabled:opacity-35";
const primaryButton = "inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand-red px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#852020] disabled:opacity-60";

export default function DemoBooking({ today }: { today: string }) {
  const firstMonth = today.slice(0, 7);
  const [month, setMonth] = useState(firstMonth);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [horarios, setHorarios] = useState<DemoHorario[]>([]);
  const [selectedDay, setSelectedDay] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [contact, setContact] = useState({ nombre: "", email: "", telefono: "" });
  const [fields, setFields] = useState<Partial<Record<ContactField, string[]>>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<DemoConfirmacion | null>(null);
  const requestKey = useRef<{ data: string; id: string } | null>(null);
  const formHeading = useRef<HTMLHeadingElement>(null);
  const confirmedHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`/api/marketing/demos?mes=${month}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.message);
        if (!controller.signal.aborted) setHorarios(body.horarios);
      } catch {
        if (!controller.signal.aborted) {
          setHorarios([]);
          setLoadError("No pudimos cargar los horarios.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [month, refresh]);

  useEffect(() => {
    if (selectedId) formHeading.current?.focus();
  }, [selectedId]);

  useEffect(() => {
    if (confirmation) confirmedHeading.current?.focus();
  }, [confirmation]);

  const byDay = new Map<string, DemoHorario[]>();
  for (const horario of horarios) {
    const day = demoLocalDate(horario.inicio);
    const daySlots = byDay.get(day) ?? [];
    daySlots.push(horario);
    byDay.set(day, daySlots);
  }

  const daySlots = byDay.get(selectedDay) ?? [];
  const selected = daySlots.find((horario) => horario.id === selectedId);
  const monthStart = new Date(`${month}-01T00:00:00Z`);
  const padding = (monthStart.getUTCDay() + 6) % 7;
  const days = new Date(Date.parse(`${shiftDemoMonth(month, 1)}-01T00:00:00Z`) - 1).getUTCDate();

  function reload() {
    setLoading(true);
    setLoadError("");
    setRefresh((value) => value + 1);
  }

  function changeMonth(offset: number) {
    setMonth(shiftDemoMonth(month, offset));
    setLoading(true);
    setLoadError("");
    setHorarios([]);
    setSelectedDay("");
    setSelectedId("");
    setSubmitError("");
  }

  async function reserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || submitting) return;
    setSubmitting(true);
    setFields({});
    setSubmitError("");
    try {
      const data = { ...contact, sesionId: selected.id };
      const serialized = JSON.stringify(data);
      if (requestKey.current?.data !== serialized) {
        requestKey.current = { data: serialized, id: crypto.randomUUID() };
      }
      const response = await fetch("/api/marketing/demos/reservas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, solicitudId: requestKey.current.id }),
      });
      const body = await response.json();
      if (!response.ok) {
        setFields(body.fields ?? {});
        setSubmitError(body.message || "No pudimos confirmar tu reserva.");
        if (body.code === "horario_no_disponible") {
          setSelectedId("");
          reload();
        }
        if (body.code === "solicitud_reutilizada") requestKey.current = null;
        return;
      }
      setConfirmation(body.confirmacion);
    } catch {
      setSubmitError("No pudimos comprobar tu reserva. Vuelve a confirmar para verificarla.");
    } finally {
      setSubmitting(false);
    }
  }

  if (confirmation) {
    const emailMessage = {
      enviado: `Enviamos el enlace de la sesión a ${contact.email.trim()}.`,
      pendiente: "El correo con el enlace está pendiente de envío.",
      fallido: "No se pudo enviar el correo con el enlace. Contáctanos con tu código de reserva.",
    }[confirmation.correoEstado];
    return (
      <section className="rounded-[1.75rem] border border-[#e8ddd6] bg-white p-6 shadow-sm sm:p-9">
        <CircleCheck className="size-10 text-[#24734b]" aria-hidden />
        <h2 ref={confirmedHeading} tabIndex={-1} className="mt-4 text-3xl font-bold tracking-tight">
          Tu cupo está reservado
        </h2>
        <p className="mt-3 text-brand-gray-800">
          <span className="inline-block first-letter:uppercase">{demoDateLabel(confirmation.inicio)}</span> a las {demoTimeLabel(confirmation.inicio)} (hora de Ecuador continental).
        </p>
        <p className="mt-3 break-words text-sm text-brand-gray-700">{emailMessage}</p>
        <p className="mt-5 rounded-xl bg-[#f5f2ee] p-4 text-sm">
          Código de reserva <code className="mt-1 block break-all text-xs font-semibold sm:text-sm">{confirmation.codigo}</code>
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="demo-calendar-title" className="rounded-[1.75rem] border border-[#e8ddd6] bg-white p-4 shadow-sm sm:p-7">
      <h2 id="demo-calendar-title" className="text-2xl font-bold tracking-tight">Elige cuándo asistir</h2>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-brand-gray-700">
        <Clock className="size-4 shrink-0" aria-hidden /> Hora de Ecuador continental (UTC−5)
      </p>

      <div className="mt-6 grid gap-5 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 aria-live="polite" className="text-base font-bold first-letter:uppercase">{demoMonthLabel(month)}</h3>
            <div className="flex gap-1.5">
              <button type="button" className={secondaryButton} aria-label="Mes anterior" disabled={month <= firstMonth || loading || submitting} onClick={() => changeMonth(-1)}>
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <button type="button" className={secondaryButton} aria-label="Mes siguiente" disabled={month === "2099-12" || loading || submitting} onClick={() => changeMonth(1)}>
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>

          <div aria-busy={loading} className="mt-3 grid grid-cols-7 gap-1">
            {weekdays.map((day) => <span key={day} aria-hidden className="py-1 text-center text-[11px] font-semibold text-brand-gray-600">{day}</span>)}
            {Array.from({ length: padding }, (_, i) => <span key={`pad-${i}`} aria-hidden />)}
            {Array.from({ length: days }, (_, i) => {
              const day = `${month}-${String(i + 1).padStart(2, "0")}`;
              const slots = byDay.get(day);
              const full = slots?.every((slot) => slot.disponibles === 0) ?? false;
              const available = !!slots?.length && !full;
              return (
                <button
                  key={day}
                  type="button"
                  aria-label={`${demoDateLabel(Date.parse(`${day}T12:00:00-05:00`))}, ${full ? "lleno" : available ? "con cupos" : "sin sesiones"}`}
                  aria-pressed={selectedDay === day}
                  disabled={!available || submitting}
                  onClick={() => {
                    setSelectedDay(day);
                    setSelectedId("");
                    setSubmitError("");
                  }}
                  className={cn(
                    "flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg text-sm tabular-nums",
                    available && "bg-brand-red-subtle font-bold text-brand-red enabled:hover:ring-1 enabled:hover:ring-brand-red",
                    !available && "bg-[#f8f6f4] text-brand-gray-600",
                    full && "bg-[#f2e6de] text-[#714535]",
                    selectedDay === day && "bg-brand-red text-white",
                  )}
                >
                  {i + 1}
                  {full && <span className="text-[9px] font-semibold leading-tight">Lleno</span>}
                </button>
              );
            })}
          </div>
          <div className="mt-3 min-h-6 text-sm text-brand-gray-700" aria-live="polite">
            {loading && "Cargando horarios…"}
            {loadError && <>{loadError} <button type="button" className="font-bold text-brand-red underline" onClick={reload}>Reintentar</button></>}
            {!loading && !loadError && horarios.length === 0 && "Aún no hay sesiones publicadas para este mes."}
            {!loading && !loadError && horarios.length > 0 && horarios.every((slot) => slot.disponibles === 0) && "Todos los horarios de este mes están llenos."}
          </div>
        </div>

        <div className="min-w-0 rounded-2xl bg-[#f8f5f1] p-4 sm:p-5" aria-live="polite">
          <h3 className="flex items-center gap-2 text-sm font-bold"><CalendarDays className="size-4 shrink-0 text-brand-red" aria-hidden /> Horarios de la demo</h3>
          {daySlots.length === 0 ? (
            <p className="mt-3 text-sm text-brand-gray-700">
              {selectedDay && !loading ? "Ya no hay horarios para esta fecha. Elige otro día." : "Selecciona un día con cupos para ver los horarios."}
            </p>
          ) : (
            <>
              <p className="mt-3 text-sm text-brand-gray-700 first-letter:uppercase">{demoDateLabel(daySlots[0].inicio)}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-1">
                {daySlots.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={slot.disponibles === 0 || submitting}
                    aria-pressed={selectedId === slot.id}
                    onClick={() => { setSelectedId(slot.id); setSubmitError(""); setFields({}); }}
                    className={cn(
                      "flex min-h-11 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm disabled:opacity-60",
                      selectedId === slot.id ? "border-brand-red bg-brand-red-subtle text-brand-red" : "border-[#e8ddd6] bg-white enabled:hover:border-brand-red",
                    )}
                  >
                    <span className="font-bold tabular-nums">{demoTimeLabel(slot.inicio)}</span>
                    <span className="text-xs">{slot.disponibles === 0 ? "Lleno" : `${slot.disponibles} ${slot.disponibles === 1 ? "cupo" : "cupos"}`}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {submitError && <p className="mt-4 rounded-xl bg-brand-red-subtle p-3 text-sm text-brand-red" role="alert">{submitError}</p>}
      {selected && (
        <form onSubmit={reserve} className="mt-5 scroll-mt-24 border-t border-[#e8ddd6] pt-5">
          <h3 ref={formHeading} tabIndex={-1} className="scroll-mt-24 text-lg font-bold">Confirma tus datos</h3>
          <fieldset disabled={submitting} className="mt-3 grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">Datos para la reserva</legend>
            {contactFields.map((field) => (
              <div key={field.name} className="min-w-0">
                <label htmlFor={`demo-${field.name}`} className="text-sm font-semibold">{field.label}</label>
                <input
                  id={`demo-${field.name}`}
                  type={field.type}
                  autoComplete={field.autoComplete}
                  required
                  maxLength={field.max}
                  value={contact[field.name]}
                  onChange={(event) => {
                    setContact({ ...contact, [field.name]: event.target.value });
                    setFields({ ...fields, [field.name]: undefined });
                  }}
                  aria-invalid={Boolean(fields[field.name]?.length)}
                  aria-describedby={fields[field.name]?.length ? `demo-error-${field.name}` : undefined}
                  className="mt-1 block min-h-11 w-full rounded-xl border border-[#bdafa7] bg-white px-3 text-sm"
                />
                {fields[field.name]?.length ? <p id={`demo-error-${field.name}`} className="mt-1 text-xs text-brand-red">{fields[field.name]?.[0]}</p> : null}
              </div>
            ))}
          </fieldset>
          <button type="submit" disabled={submitting} className={`${primaryButton} mt-4`}>
            {submitting ? "Confirmando reserva…" : "Reservar mi cupo"}
          </button>
        </form>
      )}
    </section>
  );
}
