import Link from 'next/link';
import { TriangleAlert } from 'lucide-react';
import type { AssistantHome } from '@/lib/assistant-results';

const focus = 'outline-none focus-visible:ring-2 focus-visible:ring-brand-red';

/** `undefined` mientras carga y `null` si no está disponible. */
export function AssistantHomePanel({ home, onNavigate }: { home?: AssistantHome | null; onNavigate?: () => void }) {
  if (home === undefined) return <p role="status" className="text-sm text-muted-foreground">Cargando el resumen de hoy…</p>;
  if (home === null) return <p role="status" className="text-sm text-muted-foreground">El resumen de hoy no está disponible. Puedes seguir usando el asistente.</p>;
  return (
    <section aria-label="Resumen de hoy" className="space-y-3">
      {home.figures.length > 0 && <ul className="grid grid-cols-2 gap-2">
        {home.figures.map(({ label, value, href }) => <li key={label}>
          <Link href={href} onClick={onNavigate} className={`block h-full rounded-xl border border-border px-3 py-2.5 hover:bg-muted ${focus}`}>
            <span className="block text-xs text-muted-foreground">{label}</span>
            <span className="mt-0.5 block break-words text-base font-semibold tabular-nums">{value}</span>
          </Link>
        </li>)}
      </ul>}
      {home.notices.length > 0 && <div className="rounded-xl border border-border">
        <h3 className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-semibold"><TriangleAlert aria-hidden="true" className="size-4 text-amber-700 dark:text-amber-300" />Pendientes</h3>
        <ul className="divide-y divide-border">
          {home.notices.map(({ id, text, href, label }) => <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1">
            <span className="min-w-0 flex-1 basis-48 py-1.5 text-sm">{text}</span>
            <Link href={href} onClick={onNavigate} className={`inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-brand-red hover:underline ${focus}`}>{label}</Link>
          </li>)}
        </ul>
      </div>}
      {home.incomplete && <p className="text-xs text-muted-foreground">Algunos datos no se pudieron consultar y no aparecen en este resumen.</p>}
    </section>
  );
}
