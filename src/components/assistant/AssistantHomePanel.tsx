import Link from 'next/link';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import type { AssistantHome } from '@/lib/assistant-results';

const focus = 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-red';
const strip = 'grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border @xl:auto-cols-fr @xl:grid-flow-col @xl:grid-cols-none';

/** `undefined` mientras carga y `null` si no está disponible. */
export function AssistantHomePanel({ home, onNavigate }: { home?: AssistantHome | null; onNavigate?: () => void }) {
  if (home === undefined) return (
    <div role="status" className={strip}>
      <span className="sr-only">Cargando el resumen de hoy…</span>
      {[0, 1, 2, 3].map((key) => <div key={key} aria-hidden="true" className="space-y-2 bg-card px-4 py-3"><div className="h-3 w-20 rounded bg-muted" /><div className="h-5 w-24 rounded bg-muted" /></div>)}
    </div>
  );
  if (home === null) return <p role="status" className="text-sm text-muted-foreground">El resumen de hoy no está disponible. Puedes seguir usando el asistente.</p>;
  return (
    <section aria-label="Resumen de hoy" className="space-y-4">
      {home.figures.length > 0 && <ul className={strip}>
        {home.figures.map(({ label, value, href }) => <li key={label} className="bg-card last:odd:col-span-2 @xl:last:odd:col-span-1">
          <Link href={href} onClick={onNavigate} className={`block h-full px-4 py-3 transition-colors hover:bg-muted ${focus}`}>
            <span className="block text-xs text-muted-foreground">{label}</span>
            <span className="mt-0.5 block break-words text-lg font-semibold tabular-nums">{value}</span>
          </Link>
        </li>)}
      </ul>}
      {home.notices.length > 0 && <div>
        <h3 className="mb-1 text-sm font-semibold">Pendientes</h3>
        <ul className="-mx-3 divide-y divide-border">
          {home.notices.map(({ id, text, href, label }) => <li key={id}>
            <Link href={href} onClick={onNavigate} className={`group flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted ${focus}`}>
              <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-pos-warn" />
              <span className="min-w-0 flex-1">{text}</span>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-brand-red group-hover:underline">{label}<ChevronRight aria-hidden="true" className="size-4" /></span>
            </Link>
          </li>)}
        </ul>
      </div>}
      {home.incomplete && <p className="text-xs text-muted-foreground">Algunos datos no se pudieron consultar y no aparecen en este resumen.</p>}
    </section>
  );
}
