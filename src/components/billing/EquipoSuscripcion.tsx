"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function EquipoSuscripcion() {
  const [nuevo, setNuevo] = useState(false);
  const [guardando, setGuardando] = useState(false);

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setGuardando(true);
    try {
      const respuesta = await apiFetch("/api/billing/equipo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(data)),
      });
      const resultado = await respuesta.json();
      if (!respuesta.ok) throw new Error(resultado.message);
      form.reset();
      setNuevo(false);
      toast.success("Acceso habilitado para esta empresa.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo dar acceso.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="font-bold">Usuarios de la empresa activa</h2>
      <p className="mt-1 text-sm text-brand-gray-600">Agrega colaboradores o dale acceso gratis a tu contador para consultar y descargar documentos.</p>
      <form onSubmit={guardar} className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">Correo electrónico<input className="mt-1 block min-h-11 w-full rounded-md border px-2" name="email" type="email" maxLength={255} required /></label>
        <label className="text-sm font-semibold">Acceso<select className="mt-1 block min-h-11 w-full rounded-md border px-2" name="tipo">
          <option value="operacion">Colaborador</option>
          <option value="contabilidad">Contador · consulta y descarga</option>
        </select></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" checked={nuevo} onChange={(event) => setNuevo(event.target.checked)} /> Crear usuario nuevo
        </label>
        {nuevo && <>
          <label className="text-sm font-semibold">Nombre<input className="mt-1 block min-h-11 w-full rounded-md border px-2" name="nombre" required minLength={2} maxLength={200} /></label>
          <label className="text-sm font-semibold">Contraseña inicial<input className="mt-1 block min-h-11 w-full rounded-md border px-2" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
        </>}
        <Button type="submit" variant="outline" disabled={guardando}>Dar acceso</Button>
      </form>
    </Card>
  );
}
