"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import Topbar from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { apiFetch } from "@/lib/apiFetch";
import {
  currentDemoDate, demoDateLabel, demoLocalInput, demoTimeLabel,
  type DemoAsistente, type DemoSesion,
} from "@/lib/demo-agenda";

const endpoint = "/api/admin/demos";

async function demoAdminRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await apiFetch(url, { ...init, cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message ?? "No pudimos completar la operación.");
  return data;
}

const mailLabels = { pendiente: "Pendiente", enviado: "Enviado", fallido: "Falló el envío" };

function DemoAttendees({ session }: { session: DemoSesion }) {
  const [result, setResult] = useState<{ asistentes: DemoAsistente[] } | { error: string }>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    demoAdminRequest<{ asistentes: DemoAsistente[] }>(`${endpoint}?sesionId=${session.id}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((error: Error) => { if (!controller.signal.aborted) setResult({ error: error.message }); });
    return () => controller.abort();
  }, [session.id, revision]);

  return (
    <section aria-labelledby="demo-admin-attendees" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="demo-admin-attendees" className="text-lg font-bold">Asistentes</h2>
        <Button type="button" variant="outline" size="sm" disabled={!result} onClick={() => {
          setResult(undefined);
          setRevision((value) => value + 1);
        }}>Actualizar</Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground first-letter:uppercase">
        {demoDateLabel(session.inicio)} a las {demoTimeLabel(session.inicio)}
      </p>
      {!result ? <p role="status" className="mt-3 text-sm">Cargando asistentes…</p> : "error" in result ? (
        <p role="alert" className="mt-3 text-sm text-destructive">{result.error}</p>
      ) : result.asistentes.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Todavía no hay reservas para esta sesión.</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th scope="col" className="p-2">Nombre</th>
                <th scope="col" className="p-2">Correo</th>
                <th scope="col" className="p-2">Teléfono</th>
                <th scope="col" className="p-2">Confirmación</th>
                <th scope="col" className="p-2">Código</th>
              </tr>
            </thead>
            <tbody>
              {result.asistentes.map((asistente) => (
                <tr key={asistente.codigo} className="border-b border-border">
                  <td className="p-2 font-semibold">{asistente.nombre}</td>
                  <td className="p-2"><a className="text-brand-red underline" href={`mailto:${encodeURIComponent(asistente.email)}`}>{asistente.email}</a></td>
                  <td className="p-2 whitespace-nowrap">{asistente.telefono}</td>
                  <td className="p-2">{mailLabels[asistente.correoEstado]}</td>
                  <td className="p-2 font-mono text-xs">{asistente.codigo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function DemoSessionForm({
  session, busy, onSave, onCancel,
}: {
  session: DemoSesion | null;
  busy: boolean;
  onSave: (data: { inicio: string; cupos: number; enlace: string; abierta: boolean }) => Promise<void>;
  onCancel: () => void;
}) {
  const locked = Boolean(session?.reservados);
  const initialStart = session ? demoLocalInput(session.inicio) : "";

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    void onSave({
      inicio: locked ? initialStart : String(values.get("inicio")),
      cupos: Number(values.get("cupos")),
      enlace: locked ? session!.enlace : String(values.get("enlace")),
      abierta: values.has("abierta"),
    });
  }

  return (
    <form id="demo-sesion-form" onSubmit={save} className="scroll-mt-24 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-bold">{session ? "Editar sesión" : "Nueva sesión"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Hora de Ecuador continental (UTC−5).</p>
      <fieldset disabled={busy} className="mt-4 grid gap-4 sm:grid-cols-2">
        <legend className="sr-only">Datos de la sesión</legend>
        <label className="space-y-1 text-sm font-semibold">
          <span>Fecha y hora</span>
          <Input name="inicio" type="datetime-local" defaultValue={initialStart} disabled={locked} required className="w-full" />
        </label>
        <label className="space-y-1 text-sm font-semibold">
          <span>Cupos</span>
          <Input name="cupos" type="number" min={Math.max(1, session?.reservados ?? 0)} max={1000} defaultValue={session?.cupos} required />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-semibold sm:col-span-2">
          <span>Enlace HTTPS de la reunión</span>
          <Input name="enlace" type="url" defaultValue={session?.enlace} disabled={locked} required maxLength={2048} />
        </label>
        {locked && <p className="text-sm text-muted-foreground sm:col-span-2">La fecha, la hora y el enlace están confirmados a los asistentes.</p>}
        <label className="flex min-h-8 items-center gap-2 text-sm font-semibold sm:col-span-2">
          <input type="checkbox" name="abierta" defaultChecked={session?.abierta ?? true} className="size-4 accent-brand-red" />
          Abrir inscripciones
        </label>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button type="submit">{busy ? "Guardando…" : session ? "Guardar cambios" : "Crear sesión"}</Button>
          {session && <Button type="button" variant="outline" onClick={onCancel}>Cancelar edición</Button>}
        </div>
      </fieldset>
    </form>
  );
}

function DemosAdmin() {
  const [month, setMonth] = useState(() => currentDemoDate().slice(0, 7));
  const [sessions, setSessions] = useState<DemoSesion[]>();
  const [listError, setListError] = useState("");
  const [editing, setEditing] = useState<DemoSesion | null>(null);
  const [attendeeSession, setAttendeeSession] = useState<DemoSesion | null>(null);
  const [revision, setRevision] = useState(0);
  const [formRevision, setFormRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    demoAdminRequest<{ sesiones: DemoSesion[] }>(`${endpoint}?mes=${month}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setSessions(data.sesiones); })
      .catch((error: Error) => { if (!controller.signal.aborted) setListError(error.message); });
    return () => controller.abort();
  }, [month, revision]);

  function refresh() {
    setSessions(undefined);
    setListError("");
    setRevision((value) => value + 1);
  }

  async function mutate(
    method: "POST" | "PATCH",
    data: { inicio: string; cupos: number; enlace: string; abierta: boolean; id?: string } | { id: string; abierta: boolean },
    message: string,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await demoAdminRequest(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if ("inicio" in data) {
        setFormRevision((value) => value + 1);
        setEditing(null);
        if (month !== data.inicio.slice(0, 7)) {
          setMonth(data.inicio.slice(0, 7));
          setAttendeeSession(null);
        }
      } else if (editing?.id === data.id) {
        setEditing(null);
      }
      setNotice(message);
      refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : "No pudimos guardar los cambios.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Topbar title="Demos" backLink={{ href: "/administracion", label: "Administración" }} />
      <main className="ui-page mx-auto w-full max-w-6xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-xl font-bold"><CalendarDays className="size-5 text-brand-red" aria-hidden /> Agenda de demos</h1>
          <Link href="/agendar-demo" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-red underline underline-offset-4">
            Ver agenda pública <ArrowUpRight className="size-4" aria-hidden />
          </Link>
        </header>
        {notice && <p role="status" className="mb-3 rounded-xl border border-border bg-muted p-3 text-sm">{notice}</p>}
        {error && <p role="alert" className="mb-3 rounded-xl border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section aria-labelledby="demo-admin-sessions" className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="demo-admin-sessions" className="text-lg font-bold">Sesiones</h2>
              <Input
                aria-label="Mes de las sesiones"
                type="month"
                value={month}
                min="2000-01"
                max="2099-12"
                disabled={busy}
                className="w-auto"
                onChange={(event) => {
                  const next = event.target.value;
                  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(next) || next === month) return;
                  setMonth(next);
                  setSessions(undefined);
                  setListError("");
                  setAttendeeSession(null);
                }}
              />
            </div>
            {listError ? (
              <p className="mt-4 text-sm text-destructive" role="alert">{listError}{" "}
                <button type="button" className="font-bold underline" onClick={refresh}>Reintentar</button>
              </p>
            ) : !sessions ? (
              <p className="mt-4 text-sm" role="status">Cargando sesiones…</p>
            ) : sessions.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">Todavía no hay sesiones para este mes.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {sessions.map((session) => (
                  <li key={session.id} className="rounded-xl border border-border p-3">
                    <h3 className="font-semibold first-letter:uppercase">{demoDateLabel(session.inicio)} · {demoTimeLabel(session.inicio)}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {session.abierta ? "Inscripciones abiertas" : "Inscripciones cerradas"} · {session.reservados}/{session.cupos} reservados
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button type="button" size="sm" variant="outline" onClick={() => setAttendeeSession(session)}>Ver asistentes</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => {
                        setEditing(session);
                        setError("");
                        setNotice("");
                        requestAnimationFrame(() => document.getElementById("demo-sesion-form")?.scrollIntoView({ block: "nearest" }));
                      }}>Editar</Button>
                      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void mutate(
                        "PATCH",
                        { id: session.id, abierta: !session.abierta },
                        session.abierta ? "Inscripciones cerradas." : "Inscripciones abiertas.",
                      )}>{session.abierta ? "Cerrar inscripciones" : "Abrir inscripciones"}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <DemoSessionForm
            key={`${editing?.id ?? "new"}-${formRevision}`}
            session={editing}
            busy={busy}
            onSave={(data) => editing
              ? mutate("PATCH", { ...data, id: editing.id }, "Cambios guardados.")
              : mutate("POST", data, "Sesión creada.")}
            onCancel={() => { setEditing(null); setError(""); }}
          />
          {attendeeSession && <div className="min-w-0 lg:col-span-2">
            <DemoAttendees key={attendeeSession.id} session={attendeeSession} />
          </div>}
        </div>
      </main>
    </>
  );
}

export default function DemosAdminPage() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <p role="status" className="p-6 text-sm">Verificando acceso…</p>;
  if (user?.rol !== "SUPERADMIN") {
    return (
      <>
        <Topbar title="Demos" backLink={{ href: "/administracion", label: "Administración" }} />
        <p role="alert" className="ui-page text-sm">La agenda se gestiona desde una cuenta de superadministración.</p>
      </>
    );
  }
  return <DemosAdmin />;
}
