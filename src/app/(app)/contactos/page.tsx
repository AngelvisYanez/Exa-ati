"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import Topbar from "@/components/layout/Topbar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "@/components/ui/table";
import { TableSkeleton } from "@/components/ui/TableSkeleton";
import { EmptyState } from "@/components/ui/EmptyState";
import ListToolbar from "@/components/lists/ListToolbar";
import { RecordCard, RecordGrid } from "@/components/lists/RecordGrid";
import { useViewMode } from "@/components/lists/useViewMode";
import { toast } from "sonner";
import { Plus, Edit, Trash2, UserCheck } from "lucide-react";

import { apiFetch } from "@/lib/apiFetch";
interface Contacto {
  id: string;
  identificacion: string;
  razonSocial: string;
  nombreComercial?: string;
  tipoIdentificacion: string;
  tipo: string;
  email?: string;
  telefono?: string;
  direccion?: string;
  esCliente: boolean;
  esProveedor: boolean;
  activo: boolean;
}

const TIPO_ID_LABEL: Record<string, string> = {
  "04": "RUC",
  "05": "Cédula",
  "06": "Pasaporte",
  "07": "Cons. Final",
};

export default function ContactosPage() {
  const [contactos, setContactos] = useState<Contacto[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [view, setView] = useViewMode("contactos");
  const [tab, setTab] = useState<"todos" | "clientes" | "proveedores">("todos");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (tab === "clientes") params.set("tipo", "cliente");
      if (tab === "proveedores") params.set("tipo", "proveedor");
      if (search.trim()) params.set("q", search.trim());
      const res = await apiFetch(`/api/contactos?${params}`);
      if (!res.ok) throw new Error("Error");
      const data = await res.json();
      setContactos(data.contactos || data.data || []);
    } catch {
      toast.error("Error al cargar contactos");
    } finally {
      setLoading(false);
    }
  }, [tab, search]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (id: string, nombre: string) => {
    if (!confirm(`¿Eliminar a "${nombre}"?`)) return;
    try {
      const res = await apiFetch(`/api/contactos?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error");
      toast.success("Contacto eliminado");
      load();
    } catch {
      toast.error("Error al eliminar");
    }
  };

  /** El RUC se consulta en el SRI; en lo demás solo se revisa el número. */
  const handleValidarSri = async ({ identificacion, tipoIdentificacion }: Contacto) => {
    const esRuc = tipoIdentificacion === "04";
    const aviso = toast.loading(esRuc ? `Consultando ${identificacion} en el SRI…` : `Revisando ${identificacion}…`);
    try {
      const numero = encodeURIComponent(identificacion);
      const res = esRuc
        ? await apiFetch(`/api/sri/contribuyente?ruc=${numero}`)
        : await apiFetch(`/api/sri/validar?identificacion=${numero}&tipo=${encodeURIComponent(tipoIdentificacion)}`);
      const data = await res.json();
      if (!res.ok) toast.warning(data.message || "No se pudo consultar.", { id: aviso });
      else if (!esRuc && !data.valido) toast.warning(`${identificacion}: ${data.mensaje}`, { id: aviso });
      else if (!esRuc && data.advertencia) toast.warning(`${identificacion}: ${data.advertencia}`, { id: aviso });
      else if (!esRuc) toast.success(`${identificacion}: el número es válido.`, { id: aviso });
      else if (data.fuente !== "SRI") toast.info(`El SRI no responde. En tus comprobantes figura como ${data.razonSocial}.`, { id: aviso });
      else if (data.estado && data.estado.toUpperCase() !== "ACTIVO") toast.warning(`${data.razonSocial}: RUC ${data.estado.toLowerCase()} en el SRI.`, { id: aviso });
      else toast.success(`${data.razonSocial}: RUC ${data.estado ? "activo" : "registrado"} en el SRI.`, { id: aviso });
    } catch {
      toast.error("No se pudo consultar. Revisa tu conexión e inténtalo de nuevo.", { id: aviso });
    }
  };

  const tabs = [
    { key: "todos" as const, label: "Todos" },
    { key: "clientes" as const, label: "Clientes" },
    { key: "proveedores" as const, label: "Proveedores" },
  ];

  return (
    <>
      <title>Contactos - OFSERCONT IA</title>
      <Topbar title="Contactos" />
      <main className="ui-page flex-1">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-brand-gray-800">Contactos</h1>
            <p className="text-xs text-brand-gray-500 mt-0.5">Clientes, proveedores y terceros registrados</p>
          </div>
          <Link href="/contactos/nuevo">
            <Button size="sm" className="bg-brand-red hover:bg-brand-red-bright text-white">
              <Plus className="w-3.5 h-3.5" /> Nuevo Contacto
            </Button>
          </Link>
        </div>

        <ListToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder="Buscar por nombre o identificación..."
          view={view}
          onViewChange={setView}
        >
          <div className="flex gap-1 bg-brand-gray-100 p-1 rounded-lg">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                  tab === t.key ? "bg-white text-brand-red shadow-sm" : "text-brand-gray-500 hover:text-brand-gray-700"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </ListToolbar>

        <div className="bg-white border border-brand-gray-200 rounded-xl overflow-hidden">
          {loading ? (
            <TableSkeleton rows={6} columns={5} />
          ) : contactos.length === 0 ? (
            <EmptyState
              icon={<UserCheck className="w-5 h-5" />}
              title="No se encontraron contactos."
              compact
            />
          ) : view === "lista" ? (
            <div className="overflow-x-auto">
              <Table className="w-full text-left border-collapse text-[13px]">
                <TableHeader>
                  <TableRow className="border-b border-brand-gray-100 text-[10px] font-bold text-brand-gray-400 uppercase tracking-wider bg-brand-gray-50/50">
                    <TableHead className="py-3 px-4 font-semibold">Identificación</TableHead>
                    <TableHead className="py-3 px-4 font-semibold">Razón Social</TableHead>
                    <TableHead className="py-3 px-4 font-semibold">Tipo ID</TableHead>
                    <TableHead className="py-3 px-4 font-semibold">Tipo</TableHead>
                    <TableHead className="py-3 px-4 font-semibold">Email</TableHead>
                    <TableHead className="py-3 px-4 font-semibold">Teléfono</TableHead>
                    <TableHead className="py-3 px-4 font-semibold text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-brand-gray-50">
                  {contactos.map((c) => (
                    <TableRow key={c.id} className="hover:bg-brand-gray-50/40 transition-colors">
                      <TableCell className="py-3 px-4 font-mono text-xs font-semibold text-brand-gray-600">{c.identificacion}</TableCell>
                      <TableCell className="py-3 px-4 font-medium text-brand-gray-800">{c.razonSocial}</TableCell>
                      <TableCell className="py-3 px-4 text-xs text-brand-gray-500">{TIPO_ID_LABEL[c.tipoIdentificacion] || c.tipoIdentificacion}</TableCell>
                      <TableCell className="py-3 px-4">
                        <div className="flex gap-1">
                          {c.esCliente && <Badge variant="outline" className="text-[9px] bg-sky-50 text-brand-sky border-sky-200">Cliente</Badge>}
                          {c.esProveedor && <Badge variant="outline" className="text-[9px] bg-amber-50 text-amber-700 border-amber-200">Proveedor</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="py-3 px-4 text-xs text-brand-gray-500">{c.email || "—"}</TableCell>
                      <TableCell className="py-3 px-4 text-xs text-brand-gray-500">{c.telefono || "—"}</TableCell>
                      <TableCell className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => handleValidarSri(c)}
                          className="inline-flex items-center gap-1 text-brand-red hover:text-brand-red-bright text-xs font-semibold border border-brand-gray-200 hover:bg-brand-gray-50 px-2 py-1 rounded-lg transition-colors mr-1 cursor-pointer"
                          title={c.tipoIdentificacion === "04" ? "Consultar en el SRI" : "Revisar el número"}
                        >
                          <UserCheck className="w-3 h-3" /> SRI
                        </button>
                        <Link
                          href={`/contactos/${c.id}`}
                          className="inline-flex items-center gap-1 text-brand-red hover:text-brand-red-bright text-xs font-semibold border border-brand-gray-200 hover:bg-brand-gray-50 px-2 py-1 rounded-lg transition-colors mr-1"
                        >
                          <Edit className="w-3 h-3" /> Editar
                        </Link>
                        <button
                          onClick={() => handleDelete(c.id, c.razonSocial)}
                          className="inline-flex items-center gap-1 text-red-500 hover:text-brand-red text-xs font-semibold border border-red-100 hover:bg-brand-red-subtle px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Eliminar
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="p-3">
              <RecordGrid>
                {contactos.map((c) => (
                  <RecordCard
                    key={c.id}
                    title={c.razonSocial}
                    subtitle={c.identificacion}
                    fields={[
                      { label: "Tipo ID", value: TIPO_ID_LABEL[c.tipoIdentificacion] || c.tipoIdentificacion },
                      {
                        label: "Tipo",
                        value: (
                          <div className="flex gap-1">
                            {c.esCliente && <Badge variant="outline" className="text-[9px] bg-sky-50 text-brand-sky border-sky-200">Cliente</Badge>}
                            {c.esProveedor && <Badge variant="outline" className="text-[9px] bg-amber-50 text-amber-700 border-amber-200">Proveedor</Badge>}
                          </div>
                        ),
                      },
                      { label: "Email", value: c.email || "—" },
                      { label: "Teléfono", value: c.telefono || "—" },
                    ]}
                    actions={
                      <>
                        <button
                          onClick={() => handleValidarSri(c)}
                          className="inline-flex items-center gap-1 text-brand-red hover:text-brand-red-bright text-xs font-semibold border border-brand-gray-200 hover:bg-brand-gray-50 px-2 py-1 rounded-lg transition-colors mr-1 cursor-pointer"
                          title={c.tipoIdentificacion === "04" ? "Consultar en el SRI" : "Revisar el número"}
                        >
                          <UserCheck className="w-3 h-3" /> SRI
                        </button>
                        <Link
                          href={`/contactos/${c.id}`}
                          className="inline-flex items-center gap-1 text-brand-red hover:text-brand-red-bright text-xs font-semibold border border-brand-gray-200 hover:bg-brand-gray-50 px-2 py-1 rounded-lg transition-colors mr-1"
                        >
                          <Edit className="w-3 h-3" /> Editar
                        </Link>
                        <button
                          onClick={() => handleDelete(c.id, c.razonSocial)}
                          className="inline-flex items-center gap-1 text-red-500 hover:text-brand-red text-xs font-semibold border border-red-100 hover:bg-brand-red-subtle px-2 py-1 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" /> Eliminar
                        </button>
                      </>
                    }
                  />
                ))}
              </RecordGrid>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
