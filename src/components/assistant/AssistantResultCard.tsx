import Link from 'next/link';
import { ArrowUpRight, CheckCircle2, Clock3, Download, ListChecks, Search, TriangleAlert } from 'lucide-react';
import { downloadLink, moduleLink, type AssistantResult, type AssistantResultAction } from '@/lib/assistant-results';

const states = {
  result: { label: 'Consulta', icon: ListChecks, style: 'bg-muted text-foreground' },
  completed: { label: 'Completada', icon: CheckCircle2, style: 'bg-emerald-50 text-emerald-800' },
  queued: { label: 'En proceso', icon: Clock3, style: 'bg-amber-50 text-amber-900' },
  handoff: { label: 'Requiere tu intervención', icon: ArrowUpRight, style: 'bg-amber-50 text-amber-900' },
  empty: { label: 'Sin resultados', icon: Search, style: 'bg-muted text-muted-foreground' },
  attention: { label: 'Revisar estado', icon: TriangleAlert, style: 'bg-amber-50 text-amber-900' },
};

/** Importes, porcentajes y cantidades van a la derecha para compararlos. Los códigos se leen como texto. */
function numericColumns({ headers, rows }: NonNullable<AssistantResult['table']>) {
  return headers.map((head, column) => !/c[oó]digo|serie|n[uú]mero|secuencial/i.test(head)
    && rows.some((row) => row[column] !== '—')
    && rows.every((row) => /^(?:—|[-\d.,\s]*\$[-\d.,\s]*|[+-]?[\d.,]+\s?%|-?[\d.,]{1,6})$/.test(row[column] ?? '—')));
}

export function AssistantResultCard({ result, busy, onAction, onNavigate }: {
  result: AssistantResult; busy: boolean; onAction: (action: AssistantResultAction) => void; onNavigate?: () => void;
}) {
  const status = states[result.status];
  const Icon = status.icon;
  const max = Math.max(0, ...(result.chart ?? []).map(({ value }) => Math.abs(value)));
  const right = result.table ? numericColumns(result.table) : [];
  return (
    <section aria-label={result.title} className="overflow-hidden rounded-xl border border-border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
        <h3 className="flex-1 text-sm font-semibold leading-snug">{result.title}</h3>
        {result.status !== 'result' && <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${status.style}`}><Icon aria-hidden="true" className="size-3.5" />{status.label}</span>}
      </header>
      {!!result.metrics?.length && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 @lg:grid-cols-3">
          {result.metrics.map(({ label, value }, index) => <div key={`${label}-${index}`} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-0.5 break-words text-base font-semibold tabular-nums">{value}</dd>
          </div>)}
        </dl>
      )}
      {!!result.chart?.length && (
        <figure className="border-t border-border px-4 py-4" aria-label="Comparación visual de los importes">
          <ul className="space-y-2.5">
            {result.chart.map(({ label, value, display }) => <li key={label}>
              <div className="mb-1 flex items-baseline justify-between gap-2 text-xs"><span>{label}</span><span className="font-semibold tabular-nums">{display}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-brand-red" style={{ width: `${max ? Math.abs(value) / max * 100 : 0}%` }} /></div>
            </li>)}
          </ul>
        </figure>
      )}
      {result.table && (
        <div className="border-t border-border">
          <div className="overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-red" tabIndex={0} role="region" aria-label={`Tabla de ${result.title}`}>
            <table className="w-full min-w-max text-left text-sm">
              <caption className="sr-only">{result.title}</caption>
              <thead className="text-xs text-muted-foreground"><tr>{result.table.headers.map((head, index) => <th key={index} scope="col" className={`px-3 py-2 font-medium first:pl-4 last:pr-4 ${right[index] ? 'text-right' : ''}`}>{head}</th>)}{result.table.rowActions && <th scope="col" className="px-3 py-2 font-medium first:pl-4 last:pr-4">Acción</th>}</tr></thead>
              <tbody className="divide-y divide-border">{result.table.rows.map((row, index) => {
                const action = result.table?.rowActions?.[index];
                return <tr key={index}>{row.map((cell, column) => <td key={column} className={`max-w-64 break-words px-3 py-2.5 align-middle first:pl-4 last:pr-4 tabular-nums ${right[column] ? 'text-right' : ''}`}>{cell}</td>)}
                  {result.table?.rowActions && <td className="px-3 pr-4">{action && <button type="button" disabled={busy} onClick={() => onAction(action)} className="min-h-11 whitespace-nowrap rounded-md font-semibold text-brand-red outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50">{action.label}</button>}</td>}
                </tr>;
              })}</tbody>
            </table>
          </div>
          {result.table.total !== undefined && result.table.total > result.table.rows.length && <p className="px-4 py-2 text-xs text-muted-foreground">{result.table.rows.length} de {result.table.total} registros. Abre el módulo para ver el resto.</p>}
          {result.table.total === undefined && result.table.truncated && <p className="px-4 py-2 text-xs text-muted-foreground">Se muestran los primeros {result.table.rows.length} registros. Abre el módulo para ver el resto.</p>}
        </div>
      )}
      {result.notes?.map(({ label, items }) => <section key={label} className="border-t border-border px-4 py-3">
        <h4 className="text-xs font-semibold">{label}</h4><ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-muted-foreground">{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
      </section>)}
      {(!!result.links?.length || !!result.actions?.length) && <footer className="flex flex-wrap items-center gap-x-4 border-t border-border px-4 py-1">
        {result.actions?.map((action) => <button key={action.name} type="button" disabled={busy} className="min-h-11 rounded-md text-sm font-semibold text-brand-red outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50" onClick={() => onAction(action)}>{action.label}</button>)}
        {result.links?.map(({ href, label }) => downloadLink(href)
          ? <a key={href} href={href} download className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-semibold text-brand-red outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-red"><Download aria-hidden="true" className="size-3.5" />{label}</a>
          : moduleLink(href) ? <Link key={href} href={href} onClick={onNavigate} className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-semibold text-brand-red outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-red">{label}<ArrowUpRight aria-hidden="true" className="size-3.5" /></Link> : null)}
      </footer>}
    </section>
  );
}
