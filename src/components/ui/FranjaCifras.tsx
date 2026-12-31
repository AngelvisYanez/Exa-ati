import { cn } from "@/lib/utils";

export type Cifra = { label: string; value: string; detail?: string };

/** Cifras del período en una sola franja. `soloDosEnMovil` deja las dos primeras, sin tarjeta, en pantallas angostas. */
export function FranjaCifras({ cifras, label, soloDosEnMovil = false }: { cifras: Cifra[]; label: string; soloDosEnMovil?: boolean }) {
  return (
    <section aria-label={label} className={cn(
      "overflow-hidden border-brand-gray-200",
      soloDosEnMovil ? "md:rounded-xl md:border md:bg-card" : "rounded-xl border bg-card"
    )}>
      {/* Los márgenes negativos esconden las líneas que quedarían en el borde exterior. */}
      <dl className="-mt-px -ml-px grid grid-cols-2 xl:grid-cols-4">
        {cifras.map(({ label: nombre, value, detail }, index) => (
          <div key={nombre} className={cn(
            "@container min-w-0 border-brand-gray-100",
            soloDosEnMovil
              ? cn("px-1 md:border-t md:border-l md:px-5 md:py-4", index > 1 && "hidden md:block")
              : "border-t border-l px-4 py-3.5 md:px-5 md:py-4"
          )}>
            <dt className="text-sm text-brand-gray-600">{nombre}</dt>
            <dd className="mt-1 text-[clamp(1.125rem,12cqi,1.5rem)] leading-tight font-semibold tracking-[-0.02em] text-brand-gray-900 tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            {detail && <dd className={cn("mt-1 text-[13px] text-brand-gray-600", soloDosEnMovil && "hidden md:block")}>{detail}</dd>}
          </div>
        ))}
      </dl>
    </section>
  );
}
