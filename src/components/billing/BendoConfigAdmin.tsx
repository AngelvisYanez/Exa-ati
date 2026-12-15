"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiFetch";

/** Configuración de BENDO (Geopagos), igual que en exacontable: credenciales en la base, no en .env. */
type Form = {
  activo: boolean;
  sandbox: boolean;
  clientId: string;
  clientSecret: string;
  pointOfSale: string;
  checkoutBaseUrl: string;
};

const empty: Form = { activo: false, sandbox: true, clientId: "", clientSecret: "", pointOfSale: "", checkoutBaseUrl: "" };
const inputClass = "mt-1 w-full rounded-lg border border-brand-gray-200 px-3 py-2 text-sm";

export default function BendoConfigAdmin() {
  const [form, setForm] = useState<Form>(empty);
  const [validadoAt, setValidadoAt] = useState<string | null>(null);
  const [entorno, setEntorno] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/admin/metodos-pago/bendo");
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "No se pudo cargar BENDO");
      const { activo, sandbox, validadoAt: validado, config } = json.data;
      setForm({
        activo, sandbox,
        clientId: config.clientId ?? "",
        clientSecret: config.clientSecret ?? "",
        pointOfSale: config.pointOfSale ?? "",
        checkoutBaseUrl: config.checkoutBaseUrl ?? "",
      });
      setValidadoAt(validado);
      setEntorno(Boolean(json.data.entorno));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo cargar BENDO");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch("/api/admin/metodos-pago/bendo", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.message || "No se pudo guardar BENDO");
      toast.success("Configuración de BENDO guardada. Prueba la conexión.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar BENDO");
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const res = await apiFetch("/api/admin/metodos-pago/bendo/test", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || "La conexión con BENDO falló");
      toast.success(`Conexión correcta (${json.ambiente}). Punto de venta ${json.pointOfSale}`);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La conexión con BENDO falló");
    } finally {
      setTesting(false);
    }
  };

  const text = (key: "clientId" | "clientSecret" | "pointOfSale" | "checkoutBaseUrl", label: string, hint?: string, type = "text") => (
    <label className="text-xs font-medium text-brand-gray-700">
      {label}
      <input
        type={type}
        autoComplete="off"
        className={inputClass}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
      {hint && <span className="mt-1 block font-normal text-brand-gray-500">{hint}</span>}
    </label>
  );

  return (
    <section className="mt-8 space-y-4">
      <div>
        <h2 className="text-lg font-bold text-brand-gray-800">BENDO · Pago con tarjeta</h2>
        <p className="text-xs text-brand-gray-500">
          Credenciales de Geopagos para cobrar suscripciones con tarjeta. El webhook se configura solo en cada link de pago.
        </p>
      </div>
      {loading ? (
        <p className="text-sm text-brand-gray-500">Cargando…</p>
      ) : (
        <form onSubmit={save} className="grid gap-3 rounded-xl border border-brand-gray-200 bg-white p-4 md:grid-cols-2">
          {text("clientId", "Client ID")}
          {text("clientSecret", "Client Secret", "Déjalo como está para conservar el guardado.", "password")}
          {text("pointOfSale", "Punto de venta (opcional)", "Vacío: se usa el primer punto de venta del comercio.")}
          {text("checkoutBaseUrl", "URL de checkout", "Obligatoria en producción. En sandbox se usa la de preproducción.")}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.sandbox} onChange={(e) => setForm({ ...form, sandbox: e.target.checked })} />
            Modo sandbox (pruebas)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
            Mostrar pago con tarjeta a los suscriptores
          </label>
          {entorno && (
            <p className="rounded-lg bg-brand-gray-50 p-3 text-xs text-brand-gray-600 md:col-span-2">
              BENDO está activo con las credenciales de las variables de entorno del servidor. Si guardas
              credenciales aquí, estas pasan a mandar.
            </p>
          )}
          <p className="text-xs text-brand-gray-500 md:col-span-2">
            {validadoAt
              ? `Última prueba correcta: ${new Date(validadoAt).toLocaleString("es-EC")}`
              : "Sin probar desde el último cambio."}
          </p>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button disabled={saving} className="rounded-lg bg-brand-red px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
              {saving ? "Guardando…" : "Guardar BENDO"}
            </button>
            <button type="button" disabled={testing} onClick={() => void test()} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">
              {testing ? "Probando…" : "Probar conexión"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
