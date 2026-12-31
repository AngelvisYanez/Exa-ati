import type { ReactNode } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatCurrency } from "@/lib/chartTheme";
import { fechaCorta, fechaEmision, numeroComprobante, tipoComprobante, contraparte } from "@/lib/documentos-resumen";
import type { Comprobante } from "@/lib/sriClient";

const celda = "border-t border-brand-gray-100 px-3.5 py-2.5 align-middle";
const cabecera = "px-3.5 py-3 text-[13px] font-semibold text-brand-gray-600";
const enlace = "rounded-sm text-left font-semibold text-brand-gray-900 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento";

/** Tabla cuando hay ancho para todas las columnas; si no, una lista con lo esencial. */
export default function ListaComprobantes({ docs, activeRuc, onOpen, acciones }: {
  docs: Comprobante[];
  activeRuc: string | null;
  onOpen?: (doc: Comprobante) => void;
  acciones?: (doc: Comprobante) => ReactNode;
}) {
  const filas = docs.map((doc) => ({ doc, parte: contraparte(doc, activeRuc), tipo: tipoComprobante(doc), numero: numeroComprobante(doc) }));

  return (
    <div className="@container">
      <table className="hidden w-full border-separate border-spacing-0 text-sm text-brand-gray-900 @4xl:table">
        <thead>
          <tr>
            <th scope="col" className={`${cabecera} text-left`}>Fecha</th>
            <th scope="col" className={`${cabecera} text-left`}>Comprobante</th>
            <th scope="col" className={`${cabecera} text-left`}>Cliente o proveedor</th>
            <th scope="col" className={`${cabecera} text-left`}>Movimiento</th>
            <th scope="col" className={`${cabecera} text-left`}>Estado</th>
            <th scope="col" className={`${cabecera} text-right`}>Total</th>
            {acciones && <th scope="col" className={`${cabecera} text-right`}>Archivos</th>}
          </tr>
        </thead>
        <tbody>
          {filas.map(({ doc, parte, tipo, numero }) => (
            <tr key={doc.claveAcceso || doc.id} className={onOpen ? "cursor-pointer transition-colors hover:bg-brand-gray-50" : undefined}
              onClick={onOpen && ((event) => {
                if (window.getSelection()?.toString()) return;
                event.currentTarget.querySelector<HTMLButtonElement>("[data-document-detail]")?.focus();
                onOpen(doc);
              })}>
              <td className={`${celda} whitespace-nowrap tabular-nums`}>{fechaEmision(doc)}</td>
              <td className={celda}>
                {tipo}
                <span className="block font-mono text-xs whitespace-nowrap text-brand-gray-600">{numero}</span>
              </td>
              <td className={celda}>
                {onOpen ? (
                  <button type="button" data-document-detail aria-label={`Ver detalle de ${tipo} ${numero}, ${parte.nombre}`} className={`${enlace} cursor-pointer`}
                    onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); onOpen(doc); }}>{parte.nombre}</button>
                ) : <span className="font-semibold [overflow-wrap:anywhere]">{parte.nombre}</span>}
                <span className="block font-mono text-xs text-brand-gray-600">{parte.identificacion}</span>
              </td>
              <td className={celda}>{parte.emitido ? "Emitido" : "Recibido"}</td>
              <td className={celda}><StatusBadge estado={doc.estado || "PENDIENTE"} /></td>
              <td className={`${celda} text-right font-semibold whitespace-nowrap tabular-nums`}>{formatCurrency(doc.importeTotal || 0)}</td>
              {acciones && <td className={celda} onClick={(event) => event.stopPropagation()}><div className="flex justify-end gap-1.5">{acciones(doc)}</div></td>}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="text-brand-gray-900 @4xl:hidden">
        {filas.map(({ doc, parte, tipo }) => {
          const contenido = (
            <>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold [overflow-wrap:anywhere]">{parte.nombre}</span>
                <span className="mt-0.5 block text-[13px] text-brand-gray-600">{tipo} · {fechaCorta(doc)}</span>
              </span>
              <span className="flex flex-col items-end gap-1.5">
                <span className="text-[15px] font-semibold whitespace-nowrap tabular-nums">{formatCurrency(doc.importeTotal || 0)}</span>
                <StatusBadge estado={doc.estado || "PENDIENTE"} className="text-xs" />
              </span>
            </>
          );
          const fila = "flex w-full items-start justify-between gap-3 px-4 py-3 text-left";
          return (
            <li key={doc.claveAcceso || doc.id} className="border-t border-brand-gray-100 first:border-t-0">
              {onOpen
                ? <button type="button" onClick={(event) => { event.currentTarget.focus(); onOpen(doc); }} className={`${fila} cursor-pointer hover:bg-brand-gray-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento`}>{contenido}</button>
                : <div className={fila}>{contenido}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
