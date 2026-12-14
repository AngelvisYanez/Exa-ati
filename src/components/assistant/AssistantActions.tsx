import { useId, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, ListChecks, Plus, Search, Trash2 } from 'lucide-react';
import { resultLabel, type ActionInput, type AssistantCapability } from '@/lib/assistant-results';

type Values = Record<string, unknown>;
const inputClass = 'min-h-11 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-red';
const minorButton = 'inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50';
const kindLabel = { read: 'Consultar', write: 'Preparar cambio', guide: 'Abrir módulo' } as const;

export function AssistantActions({ capabilities, currentModule, busy, error, onRun, onClose }: {
  capabilities: AssistantCapability[]; currentModule: string | null; busy: boolean;
  error?: string; onRun: (name: string, args: Values, label: string) => Promise<boolean>; onClose: () => void;
}) {
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState<AssistantCapability | null>(null);
  const id = useId();
  const query = normalize(term);
  const filtered = capabilities.filter((action) => normalize(`${action.label} ${action.module.replaceAll('-', ' ')} ${kindLabel[action.kind]}`).includes(query))
    .sort((a, b) => Number(b.module === currentModule) - Number(a.module === currentModule));
  return (
    <section aria-label="Acciones disponibles" className="flex min-h-0 flex-1 flex-col bg-card">
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2">
        <button type="button" className={minorButton} onClick={() => selected ? setSelected(null) : onClose()}><ArrowLeft aria-hidden="true" className="size-4" />{selected ? 'Ver acciones' : 'Volver al chat'}</button>
        <span className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><ListChecks className="size-4" aria-hidden="true" />Acciones disponibles</span>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
        {selected ? <ActionForm key={`${selected.name}:${selected.module}`} capability={selected} busy={busy} error={error} onRun={async (values) => { if (await onRun(selected.name, values, selected.label)) onClose(); }} /> : <>
          <div className="relative mb-3"><Search aria-hidden="true" className="absolute left-3 top-3.5 size-4 text-muted-foreground" />
            <label htmlFor={id} className="sr-only">Buscar una acción</label><input id={id} className={`${inputClass} pl-9`} value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Buscar por operación o módulo" />
          </div>
          {filtered.length ? <ul className="divide-y divide-border">{filtered.map((capability) => (
            <li key={`${capability.name}:${capability.module}`}><button type="button" disabled={busy} onClick={() => setSelected(capability)} className="flex min-h-14 w-full items-center gap-3 rounded-lg p-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50">
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{capability.label}</span><span className="text-xs text-muted-foreground">{resultLabel(capability.module.replaceAll('-', ' '))} · {kindLabel[capability.kind]}</span></span>
              <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-brand-red" />
            </button></li>
          ))}</ul> : <p className="py-3 text-sm text-muted-foreground">No encontré acciones con esa búsqueda.</p>}
        </>}
      </div>
    </section>
  );
}

function normalize(value: string) { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); }

function ActionForm({ capability, busy, error, onRun }: { capability: AssistantCapability; busy: boolean; error?: string; onRun: (values: Values) => Promise<void> }) {
  const [values, setValues] = useState<Values>(capability.preset ?? {});
  const fields = Object.entries(capability.schema.properties ?? {}).filter(([key]) => !Object.hasOwn(capability.preset ?? {}, key));
  function submit(event: FormEvent) { event.preventDefault(); if (!busy) void onRun(values); }
  return <form className="mx-auto max-w-xl space-y-4" onSubmit={submit}>
    <div><h3 className="text-base font-semibold">{capability.label}</h3>
      {capability.kind === 'write' && <p className="mt-1 text-sm text-muted-foreground">Podrás revisar los datos de la operación antes de confirmarla.</p>}
    </div>
    {fields.map(([key, schema]) => <InputField key={key} label={resultLabel(key)} schema={schema} required={!!capability.schema.required?.includes(key)} value={values[key]} onChange={(value) => setValues((current) => update(current, key, value))} />)}
    {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Procesando la acción…</p>}
    <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand-red px-4 text-sm font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-brand-red focus-visible:ring-offset-2 disabled:opacity-50">{kindLabel[capability.kind]}<ArrowRight className="size-4" aria-hidden="true" /></button>
  </form>;
}

function update(values: Values, key: string, value: unknown) {
  const next = { ...values };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
}

function InputField({ label, schema, required, value, onChange }: { label: string; schema: ActionInput; required: boolean; value: unknown; onChange: (value: unknown) => void }) {
  const id = useId();
  if (schema.type === 'object') {
    const fields = value && typeof value === 'object' ? value as Values : {};
    return <fieldset className="space-y-2 rounded-lg border border-border p-3"><legend className="px-1 text-xs font-semibold">{label}</legend>
      {Object.entries(schema.properties ?? {}).map(([key, child]) => <InputField key={key} label={resultLabel(key)} schema={child} required={(required || !!value) && !!schema.required?.includes(key)} value={fields[key]} onChange={(next) => onChange(update(fields, key, next))} />)}
    </fieldset>;
  }
  if (schema.type === 'array' && schema.items) {
    const entries = Array.isArray(value) ? value : [];
    const item = schema.items;
    return <fieldset className="space-y-2 rounded-lg border border-border p-3"><legend className="px-1 text-xs font-semibold">{label}</legend>
      {entries.map((entry, index) => <div key={index} className="flex items-start gap-2"><div className="min-w-0 flex-1"><InputField label={`${label} ${index + 1}`} schema={item} required value={entry} onChange={(next) => onChange(entries.map((old, position) => position === index ? next : old))} /></div>
        <button type="button" className={minorButton} onClick={() => onChange(entries.filter((_, position) => position !== index))} aria-label={`Quitar ${label} ${index + 1}`}><Trash2 aria-hidden="true" className="size-4" /></button>
      </div>)}
      <button type="button" disabled={entries.length >= (schema.maxItems ?? 30)} className={`${minorButton} text-brand-red`} onClick={() => onChange([...entries, item.type === 'object' ? {} : ''])}><Plus aria-hidden="true" className="size-4" />Añadir {label.toLowerCase()}</button>
      {required && !entries.length && <p className="text-xs text-muted-foreground">Agrega al menos un elemento.</p>}
    </fieldset>;
  }
  const dropdown = schema.enum ?? (schema.type === 'boolean' ? ['true', 'false'] : null);
  const number = schema.type === 'number' || schema.type === 'integer';
  return <div className="space-y-1"><label htmlFor={id} className="block text-xs font-semibold">{label}</label>
    {dropdown ? <select id={id} className={inputClass} required={required} value={value === undefined ? '' : String(value)} onChange={(event) => {
      const next = event.target.value;
      onChange(next === '' ? undefined : schema.type === 'boolean' ? next === 'true' : next);
    }}><option value="">Seleccionar</option>{dropdown.map((option) => <option key={option} value={option}>{option === 'true' ? 'Sí' : option === 'false' ? 'No' : option}</option>)}</select>
      : <input id={id} className={inputClass} required={required} aria-describedby={schema.description ? `${id}-hint` : undefined} type={number ? 'number' : schema.format === 'date' ? 'date' : schema.format === 'email' ? 'email' : 'text'} step={schema.type === 'integer' ? 1 : number ? 'any' : undefined} value={value === undefined ? '' : String(value)} onChange={(event) => {
        const next = event.target.value;
        onChange(next === '' ? undefined : number ? Number(next) : next);
      }} />}
    {schema.description && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{schema.description}</p>}
  </div>;
}
