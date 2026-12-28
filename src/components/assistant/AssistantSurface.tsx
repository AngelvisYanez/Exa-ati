"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Bot, Camera, ListChecks, MessageSquarePlus, Send, X } from 'lucide-react';
import { dejarFoto, type DestinoFoto } from '@/lib/foto-factura';
import { moduleFromPath } from '@/lib/modules-catalog';
import { downloadLink, moduleLink, type AssistantCapability } from '@/lib/assistant-results';
import { useAssistant } from './AssistantProvider';
import { AssistantHomePanel } from './AssistantHomePanel';
import { AssistantActions } from './AssistantActions';
import { AssistantResultCard } from './AssistantResultCard';
import { AssistantText } from './AssistantText';

const publicSuggestions = ['¿Cuánto cuesta EXA ATI?', '¿Cómo creo una cuenta?', '¿Qué puedo hacer con EXA ATI?'];
const fieldClass = 'min-h-11 rounded-xl border border-border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-brand-red';
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50';

export function AssistantSurface({ onClose, initialQuestion }: { onClose?: () => void; initialQuestion?: string }) {
  const assistant = useAssistant();
  return <AssistantContent key={assistant.scope} onClose={onClose} initialQuestion={initialQuestion} />;
}

function AssistantContent({ onClose, initialQuestion }: { onClose?: () => void; initialQuestion?: string }) {
  const assistant = useAssistant();
  const { mode, messages, busy, proposal, error, providerIssue, company, pathname, capabilities, home } = assistant;
  const [draft, setDraft] = useState(initialQuestion ?? '');
  const [showActions, setShowActions] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const headingId = useId();
  const currentModule = moduleFromPath(pathname);
  const relevant = [...new Set([...capabilities.filter((item) => item.module === currentModule), ...capabilities])].filter(({ name }) => name !== 'comparar_meses' && name !== 'consultar_ganancia').slice(0, 3);
  const canCompare = capabilities.some(({ name }) => name === 'comparar_meses');
  const canProfit = capabilities.some(({ name }) => name === 'consultar_ganancia');

  const destinosFoto = ([
    { destino: 'gasto', accion: 'registrar_gasto', href: '/gastos', texto: 'Es un gasto' },
    { destino: 'compra', accion: 'registrar_compra', href: '/inventario', texto: 'Es mercadería para vender' },
  ] satisfies { destino: DestinoFoto; accion: string; href: string; texto: string }[]).filter(({ accion }) => capabilities.some(({ name }) => name === accion));

  /** La foto no pasa por la conversación: se lee y se revisa en el formulario del módulo. */
  function registrarFoto(destino: DestinoFoto, href: string) {
    dejarFoto({ archivo: foto!, destino });
    setFoto(null);
    router.push(href);
    onClose?.();
  }

  /** Las consultas completas se ejecutan al pulsar. Las demás quedan escritas para añadir los datos. */
  function pick({ name, kind, label, schema, preset }: AssistantCapability) {
    const missing = (schema.required ?? []).some((field) => preset?.[field] === undefined);
    if (kind === 'read' && !missing) void assistant.runAction(name, preset ?? {}, label);
    else setDraft(label);
  }

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [messages, proposal, busy, error, showActions]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim() || busy) return;
    void assistant.send(draft);
    setDraft('');
  }

  return (
    <section aria-labelledby={headingId} className="flex h-full min-h-0 flex-col overflow-hidden bg-card text-foreground">
      <header className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border px-4 py-3 sm:px-5">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-red-subtle text-brand-red"><Bot className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <h2 id={headingId} className="font-semibold tracking-tight">Asistente EXA-ATI</h2>
          <p className="truncate text-xs text-muted-foreground">{mode === 'operational' ? company : 'Ayuda con EXA-ATI'}</p>
        </div>
        {onClose && pathname !== '/' && <Link href="/asistente" aria-label="Abrir asistente en pantalla completa" onClick={onClose} className={`${buttonClass} hidden sm:inline-flex`}><ArrowUpRight className="size-4" /></Link>}
        {onClose && <button type="button" aria-label="Cerrar el asistente" className={buttonClass} onClick={onClose}><X className="size-5" /></button>}
      </header>

      {mode === 'operational' && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2 sm:px-5">
          <label className="sr-only" htmlFor={`${inputId}-history`}>Conversación</label>
          <select id={`${inputId}-history`} className={`${fieldClass} min-w-0 flex-1`} value={assistant.history.active} disabled={busy} onChange={(event) => assistant.selectConversation(event.target.value)}>
            {assistant.history.threads.map((thread) => <option key={thread.id} value={thread.id}>{thread.messages.find(({ role }) => role === 'user')?.content.slice(0, 64) || 'Conversación nueva'}</option>)}
          </select>
          <button type="button" aria-label="Nueva conversación" className={`${buttonClass} border border-border`} disabled={busy} onClick={() => { assistant.selectConversation('new'); setDraft(''); setShowActions(false); }}><MessageSquarePlus className="size-4" /></button>
          <button type="button" aria-expanded={showActions} className={`${buttonClass} border border-border text-brand-red`} disabled={busy || !capabilities.length || !!proposal} onClick={() => setShowActions(!showActions)}><ListChecks className="size-4" aria-hidden="true" />Acciones</button>
        </div>
      )}

      {showActions ? <AssistantActions capabilities={capabilities} currentModule={currentModule} busy={busy} error={error} onRun={assistant.runAction} onClose={() => setShowActions(false)} /> : <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
        <div className="mx-auto max-w-3xl space-y-4" role="log" aria-label="Conversación con el asistente" aria-live="polite">
          {mode === 'billing' && <p>Activa o renueva tu suscripción para usar las operaciones de tu plan. <Link className="font-semibold text-brand-red underline" href="/suscripcion" onClick={onClose}>Ver suscripción</Link></p>}
          {mode === 'login' && <p>Inicia sesión para consultar tu empresa y realizar operaciones. <Link className="font-semibold text-brand-red underline" href="/iniciar-sesion" onClick={onClose}>Iniciar sesión</Link></p>}
          {mode === 'loading' && <p className="text-sm text-muted-foreground">Cargando sesión…</p>}
          {(mode === 'operational' || mode === 'public') && messages.length === 0 && (
            <div className="space-y-3">
              {mode === 'operational' && <AssistantHomePanel home={home} onNavigate={onClose} />}
              <p className="font-semibold">{mode === 'public' ? '¿En qué puedo orientarte?' : '¿Qué necesitas hacer hoy?'}</p>
              {mode === 'public' && publicSuggestions.map((suggestion) => <button type="button" key={suggestion} className={`${buttonClass} mr-2 border border-border text-left hover:bg-muted`} onClick={() => setDraft(suggestion)}>{suggestion}<ArrowDownLeft aria-hidden="true" className="size-3 shrink-0" /></button>)}
              {mode === 'operational' && canCompare && <button type="button" disabled={busy} className={`${buttonClass} mr-2 border border-border text-left hover:bg-muted`} onClick={() => void assistant.runAction('comparar_meses', {}, 'Comparar este mes con el anterior')}>Comparar este mes con el anterior</button>}
              {mode === 'operational' && canProfit && <button type="button" disabled={busy} className={`${buttonClass} mr-2 border border-border text-left hover:bg-muted`} onClick={() => void assistant.runAction('consultar_ganancia', {}, '¿Cuánto gané este mes?')}>¿Cuánto gané este mes?</button>}
              {mode === 'operational' && relevant.map((item) => <button type="button" key={`${item.name}-${item.label}`} disabled={busy} className={`${buttonClass} mr-2 border border-border text-left hover:bg-muted`} onClick={() => pick(item)}>{item.label}</button>)}
            </div>
          )}
          {messages.map(({ role, content, href, results }, index) => (
            <div key={index} className={role === 'user' ? 'ml-auto max-w-[90%] rounded-2xl bg-brand-red-subtle px-4 py-3' : results?.length ? 'min-w-0 space-y-3' : 'max-w-[95%] rounded-2xl bg-muted px-4 py-3'}>
              <span className="sr-only">{role === 'user' ? 'Tú' : 'Asistente'}</span>
              {role === 'user' ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{content}</p> : <AssistantText onNavigate={onClose}>{content}</AssistantText>}
              {results?.map((result, index) => <AssistantResultCard key={`${result.title}-${index}`} result={result} busy={busy || !!proposal} onAction={({ name, args, label }) => void assistant.runAction(name, args, label)} onNavigate={onClose} />)}
              {!results?.length && href && downloadLink(href) && <a href={href} download className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-red underline">Descargar archivo</a>}
              {!results?.length && href && moduleLink(href) && <Link href={href} onClick={onClose} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-red underline">{mode === 'public' ? 'Ver información' : 'Abrir módulo'}<ArrowUpRight aria-hidden="true" className="size-4" /></Link>}
            </div>
          ))}
          {proposal && (
            <section aria-label="Confirmación de operación" className="rounded-2xl border border-brand-red/40 bg-card p-4">
              <h3 className="font-semibold">{proposal.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{proposal.company}{proposal.ruc ? ` · RUC ${proposal.ruc}` : ''}</p>
              {proposal.position && proposal.total && <p className="mt-2 text-xs font-semibold text-brand-red">Paso {proposal.position} de {proposal.total}</p>}
              <ul className="my-3 space-y-1 break-words pl-4 text-sm [list-style:disc]">{proposal.details.map((detail, index) => <li key={index}>{detail}</li>)}</ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${buttonClass} bg-brand-red text-white`} disabled={busy} onClick={() => void assistant.send('', 'confirm')}>Confirmar</button>
                <button type="button" className={`${buttonClass} border border-border`} disabled={busy} onClick={() => void assistant.send('', 'cancel')}>Cancelar</button>
              </div>
            </section>
          )}
          {busy && <p role="status" className="text-sm text-muted-foreground">Procesando tu solicitud…</p>}
          {error ? <p role="alert" className="text-sm font-medium text-brand-red">{error}</p> : providerIssue && <p role="status" className="text-sm text-muted-foreground">{providerIssue}</p>}
          <div ref={end} />
        </div>
      </div>

      {(mode === 'operational' || mode === 'public') && (
        <div className="shrink-0 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          {foto && (
            <div role="group" aria-label="Foto elegida" className="mx-auto mb-3 max-w-3xl rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">¿Qué compraste en esta factura?</p>
              <p className="truncate text-xs text-muted-foreground">{foto.name}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {destinosFoto.map(({ destino, href, texto }) => <button type="button" key={destino} className={`${buttonClass} border border-border hover:bg-muted`} onClick={() => registrarFoto(destino, href)}>{texto}</button>)}
                <button type="button" className={`${buttonClass} text-muted-foreground`} onClick={() => setFoto(null)}>Quitar foto</button>
              </div>
            </div>
          )}
          <form className="mx-auto flex max-w-3xl items-end gap-2" onSubmit={submit}>
            {destinosFoto.length > 0 && (
              <>
                <input id={`${inputId}-foto`} type="file" accept="image/*" className="peer sr-only" aria-label="Registrar una factura desde una foto" onChange={(event) => { setFoto(event.target.files?.[0] ?? null); event.target.value = ''; }} />
                <label htmlFor={`${inputId}-foto`} title="Registrar una factura desde una foto" className={`${buttonClass} cursor-pointer border border-border hover:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-brand-red`}><Camera aria-hidden="true" className="size-4" /></label>
              </>
            )}
            <label className="sr-only" htmlFor={inputId}>Escribe tu consulta</label>
            <textarea id={inputId} rows={2} maxLength={mode === 'public' ? 1000 : 3000} className={`${fieldClass} max-h-32 min-w-0 flex-1 resize-none py-2`} placeholder="Escribe tu consulta" value={draft} onChange={(event) => setDraft(event.target.value)} />
            <button type="submit" aria-label="Enviar consulta" disabled={!draft.trim() || busy} className={`${buttonClass} bg-brand-red text-white`}><Send className="size-4" /></button>
          </form>
        </div>
      )}
      </>}
    </section>
  );
}
