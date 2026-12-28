"use client";

import { useEffect, useId, useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type SyntheticEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUp, ArrowUpRight, Bot, Check, ChevronDown, Copy, FileText, ListChecks, MessageSquarePlus, Paperclip, RotateCcw, X } from 'lucide-react';
import { FORMATOS_ARCHIVO, esImagen } from '@/lib/archivo-asistente';
import { dejarFoto, type DestinoFoto } from '@/lib/foto-factura';
import { moduleFromPath } from '@/lib/modules-catalog';
import { downloadLink, moduleLink, type AssistantCapability } from '@/lib/assistant-results';
import { useAssistant } from './AssistantProvider';
import { AssistantHomePanel } from './AssistantHomePanel';
import { AssistantActions } from './AssistantActions';
import { AssistantResultCard } from './AssistantResultCard';
import { AssistantSuggestions } from './AssistantSuggestions';
import { AssistantText } from './AssistantText';

const publicSuggestions = ['¿Cuánto cuesta EXA ATI?', '¿Cómo creo una cuenta?', '¿Qué puedo hacer con EXA ATI?'];
const buttonClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50';
const quietButton = `${buttonClass} hover:bg-muted`;
const isTouch = () => matchMedia('(pointer: coarse)').matches;
const threadTitle = (messages: { role: string; content: string; archivo?: string }[]) => {
  const first = messages.find(({ role }) => role === 'user');
  return (first?.archivo ?? first?.content)?.slice(0, 64) || 'Conversación nueva';
};
const linkClass = 'font-semibold text-brand-red underline';

export function AssistantSurface({ onClose, initialQuestion }: { onClose?: () => void; initialQuestion?: string }) {
  const assistant = useAssistant();
  return <AssistantContent key={assistant.scope} onClose={onClose} initialQuestion={initialQuestion} />;
}

function AssistantContent({ onClose, initialQuestion }: { onClose?: () => void; initialQuestion?: string }) {
  const assistant = useAssistant();
  const { mode, messages, busy, proposal, error, providerIssue, company, pathname, capabilities, home } = assistant;
  const [draft, setDraft] = useState(initialQuestion ?? '');
  const [showActions, setShowActions] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const lastQuestion = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const inputId = useId();
  const headingId = useId();
  const currentModule = moduleFromPath(pathname);
  const canWrite = mode === 'operational' || mode === 'public';
  const lastQuestionIndex = messages.findLastIndex(({ role }) => role === 'user');

  const destinosFoto = ([
    { destino: 'gasto', accion: 'registrar_gasto', href: '/gastos', texto: 'Registrar como gasto' },
    { destino: 'compra', accion: 'registrar_compra', href: '/inventario', texto: 'Registrar como mercadería' },
  ] satisfies { destino: DestinoFoto; accion: string; href: string; texto: string }[]).filter(({ accion }) => capabilities.some(({ name }) => name === accion));

  /** Una factura en foto también puede ir directo al formulario del módulo, sin pasar por la conversación. */
  function registrarFoto(destino: DestinoFoto, href: string) {
    dejarFoto({ archivo: archivo!, destino });
    setArchivo(null);
    router.push(href);
    onClose?.();
  }

  function write(text: string) {
    setDraft(text);
    composer.current?.focus();
  }

  /** Las consultas completas se ejecutan al pulsar. Las demás quedan escritas para añadir los datos. */
  function pick({ name, kind, label, schema, preset }: AssistantCapability) {
    const missing = (schema.required ?? []).some((field) => preset?.[field] === undefined);
    if (kind === 'read' && !missing) void assistant.runAction(name, preset ?? {}, label);
    else write(label);
  }

  // La pregunta queda arriba para leer la respuesta desde el principio. Una conversación vacía no se mueve.
  useEffect(() => {
    if (!showActions) lastQuestion.current?.scrollIntoView({ block: 'start' });
  }, [messages, busy, showActions]);
  useEffect(() => {
    if (proposal || error) end.current?.scrollIntoView({ block: 'nearest' });
  }, [proposal, error]);

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (busy || (!draft.trim() && !archivo)) return;
    if (archivo) void assistant.sendFile(draft, archivo);
    else void assistant.send(draft);
    setDraft('');
    setArchivo(null);
  }

  function adjuntar(event: ClipboardEvent | DragEvent, datos: DataTransfer) {
    const nuevo = mode === 'operational' ? datos.files[0] : undefined;
    if (!nuevo) return;
    event.preventDefault();
    setArchivo(nuevo);
  }

  /** En pantallas táctiles Enter baja de línea y se envía con el botón. */
  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || isTouch()) return;
    submit(event);
  }

  return (
    <section aria-labelledby={headingId} className="flex h-full min-h-0 flex-col overflow-hidden bg-card text-foreground">
      {onClose ? (
        <header className="flex min-h-14 shrink-0 items-center gap-3 px-4 pt-2 sm:px-5">
          <Bot aria-hidden="true" className="size-5 shrink-0 text-brand-red" />
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="text-base leading-tight font-semibold">Asistente EXA-ATI</h2>
            <p className="truncate text-xs text-muted-foreground">{mode === 'operational' ? company : 'Ayuda con EXA-ATI'}</p>
          </div>
          {pathname !== '/' && <Link href="/asistente" aria-label="Abrir asistente en pantalla completa" title="Pantalla completa" onClick={onClose} className={`${quietButton} hidden sm:inline-flex`}><ArrowUpRight aria-hidden="true" className="size-4" /></Link>}
          <button type="button" aria-label="Cerrar el asistente" title="Cerrar" className={quietButton} onClick={onClose}><X aria-hidden="true" className="size-5" /></button>
        </header>
      ) : <h2 id={headingId} className="sr-only">Asistente EXA-ATI</h2>}

      {mode === 'operational' && !showActions && (
        <div className="shrink-0 border-b border-border px-2 py-1 sm:px-3">
          <div className="mx-auto flex max-w-5xl items-center gap-1">
            <label className="sr-only" htmlFor={`${inputId}-history`}>Conversación</label>
            <div className="relative mr-auto w-full max-w-md min-w-0">
              <select id={`${inputId}-history`} className="min-h-11 w-full cursor-pointer appearance-none truncate rounded-lg bg-transparent pr-9 pl-3 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50" value={assistant.history.active} disabled={busy} onChange={(event) => assistant.selectConversation(event.target.value)}>
                {assistant.history.threads.map((thread) => <option key={thread.id} value={thread.id}>{threadTitle(thread.messages)}</option>)}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-3.5 right-3 size-4 text-muted-foreground" />
            </div>
            <button type="button" aria-label="Nueva conversación" title="Nueva conversación" className={quietButton} disabled={busy || !messages.length} onClick={() => { assistant.selectConversation('new'); setDraft(''); if (!isTouch()) composer.current?.focus(); }}><MessageSquarePlus aria-hidden="true" className="size-4" /><span className="hidden sm:inline">Nueva</span></button>
            <button type="button" className={quietButton} disabled={busy || !capabilities.length || !!proposal} onClick={() => setShowActions(true)}><ListChecks className="size-4 text-brand-red" aria-hidden="true" />Acciones</button>
          </div>
        </div>
      )}

      {showActions ? <AssistantActions capabilities={capabilities} currentModule={currentModule} busy={busy} error={error} onRun={assistant.runAction} onClose={() => setShowActions(false)} /> : <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-5">
        <div className="@container mx-auto max-w-3xl space-y-5" role="log" aria-label="Conversación con el asistente" aria-live="polite">
          {mode === 'billing' && <p>Activa o renueva tu suscripción para usar las operaciones de tu plan. <Link className={linkClass} href="/suscripcion" onClick={onClose}>Ver suscripción</Link></p>}
          {mode === 'login' && <p>Inicia sesión para consultar tu empresa y realizar operaciones. <Link className={linkClass} href="/iniciar-sesion" onClick={onClose}>Iniciar sesión</Link></p>}
          {mode === 'loading' && <p className="text-sm text-muted-foreground">Cargando sesión…</p>}
          {canWrite && messages.length === 0 && !busy && (
            <div className="space-y-6">
              {mode === 'operational' && <AssistantHomePanel home={home} onNavigate={onClose} />}
              <div>
                <h3 className="mb-1 text-sm font-semibold">{mode === 'public' ? '¿En qué puedo orientarte?' : 'Pregunta por tu negocio'}</h3>
                {mode === 'public'
                  ? <ul className="-mx-3">{publicSuggestions.map((suggestion) => <li key={suggestion}><button type="button" className={`${quietButton} w-full justify-start text-left font-medium`} onClick={() => write(suggestion)}>{suggestion}</button></li>)}</ul>
                  : <AssistantSuggestions capabilities={capabilities} currentModule={currentModule} busy={busy} onPick={pick} onShowAll={() => setShowActions(true)} onRun={(name, args, label) => void assistant.runAction(name, args, label)} />}
              </div>
            </div>
          )}
          {messages.map(({ role, content, archivo, href, results }, index) => role === 'user' ? (
            <div key={index} ref={index === lastQuestionIndex ? lastQuestion : undefined} className="ml-auto w-fit max-w-[85%] scroll-mt-4 rounded-2xl rounded-br-md bg-brand-red-subtle px-4 py-2.5">
              <span className="sr-only">Tú</span>
              {archivo && <p className="mb-1 flex items-center gap-2 text-sm font-medium"><FileText aria-hidden="true" className="size-4 shrink-0 text-brand-red" /><span className="min-w-0 break-words">{archivo}</span></p>}
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{content}</p>
            </div>
          ) : (
            <div key={index} className="min-w-0 space-y-3">
              <span className="sr-only">Asistente</span>
              <div className="max-w-[70ch]"><AssistantText onNavigate={onClose}>{content}</AssistantText></div>
              {results?.map((result, position) => <AssistantResultCard key={`${result.title}-${position}`} result={result} busy={busy || !!proposal} onAction={({ name, args, label }) => void assistant.runAction(name, args, label)} onNavigate={onClose} />)}
              <div className="-ml-2 flex flex-wrap items-center gap-x-2">
                {content && !(proposal && index === messages.length - 1) && <CopyButton text={content} />}
                {!results?.length && href && downloadLink(href) && <a href={href} download className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-brand-red hover:underline">Descargar archivo</a>}
                {!results?.length && href && moduleLink(href) && <Link href={href} onClick={onClose} className="inline-flex min-h-11 items-center gap-1 px-2 text-sm font-semibold text-brand-red hover:underline">{mode === 'public' ? 'Ver información' : 'Abrir módulo'}<ArrowUpRight aria-hidden="true" className="size-4" /></Link>}
              </div>
            </div>
          ))}
          {proposal && (
            <section aria-label="Confirmación de operación" className="rounded-xl border border-brand-red/40 bg-card p-4">
              {proposal.position && proposal.total && <p className="mb-1 text-xs font-semibold text-brand-red">Paso {proposal.position} de {proposal.total}</p>}
              <h3 className="font-semibold">{proposal.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{proposal.company}{proposal.ruc ? ` · RUC ${proposal.ruc}` : ''}</p>
              <ul className="my-3 divide-y divide-border border-y border-border text-sm">{proposal.details.map((detail, index) => <li key={index} className="break-words py-2 first-letter:uppercase">{detail}</li>)}</ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${buttonClass} bg-brand-red px-4 text-white hover:bg-brand-red-mid focus-visible:ring-offset-2`} disabled={busy} onClick={() => void assistant.send('', 'confirm')}>Confirmar</button>
                <button type="button" className={quietButton} disabled={busy} onClick={() => void assistant.send('', 'cancel')}>Cancelar</button>
              </div>
            </section>
          )}
          {busy && <p role="status" className="flex min-h-6 items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden="true" className="flex gap-1">{[0, 150, 300].map((delay) => <span key={delay} className="size-1.5 animate-[typing_1.2s_infinite] rounded-full bg-brand-red motion-reduce:animate-none" style={{ animationDelay: `${delay}ms` }} />)}</span>
            {assistant.reading ? 'Leyendo el archivo…' : 'Procesando tu solicitud…'}
          </p>}
          {error ? (
            <div role="alert" className="flex flex-wrap items-center gap-x-3 text-sm">
              <p className="py-2 font-medium text-brand-red">{error}</p>
              {assistant.canRetry && !busy && <button type="button" className={quietButton} onClick={assistant.retry}><RotateCcw aria-hidden="true" className="size-4" />Reintentar</button>}
            </div>
          ) : providerIssue && <p role="status" className="text-sm text-muted-foreground">{providerIssue}</p>}
          <div ref={end} />
        </div>
      </div>

      {canWrite && (
        <div className="shrink-0 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
          <form className="mx-auto max-w-3xl rounded-2xl border border-brand-gray-300 bg-card shadow-sm transition-colors focus-within:border-brand-red focus-within:ring-1 focus-within:ring-brand-red" onSubmit={submit} onDragOver={(event) => event.preventDefault()} onDrop={(event) => adjuntar(event, event.dataTransfer)}>
            {archivo ? (
              <div role="group" aria-label="Archivo elegido" className="border-b border-border px-4 py-1.5">
                <div className="flex items-center gap-2 text-sm">
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-brand-red" />
                  <span className="min-w-0 flex-1 truncate font-medium">{archivo.name}</span>
                  <button type="button" aria-label="Quitar archivo" title="Quitar archivo" className={`${quietButton} -mr-2`} onClick={() => setArchivo(null)}><X aria-hidden="true" className="size-4" /></button>
                </div>
                {esImagen(archivo) && destinosFoto.length > 0 && <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm text-muted-foreground">Si es una factura:</span>
                  {destinosFoto.map(({ destino, href, texto }) => <button type="button" key={destino} className={`${quietButton} border border-border`} onClick={() => registrarFoto(destino, href)}>{texto}</button>)}
                </div>}
              </div>
            ) : assistant.documento && mode === 'operational' && (
              <div className="flex items-center gap-2 border-b border-border px-4 text-sm text-muted-foreground">
                <FileText aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">Usando {assistant.documento.nombre}</span>
                <button type="button" aria-label="Dejar de usar el archivo" title="Dejar de usar el archivo" className={`${quietButton} -mr-2`} disabled={busy} onClick={assistant.dropDocument}><X aria-hidden="true" className="size-4" /></button>
              </div>
            )}
            <label className="sr-only" htmlFor={inputId}>Escribe tu consulta</label>
            <textarea ref={composer} id={inputId} rows={1} maxLength={mode === 'public' ? 1000 : 3000} className="block max-h-40 min-h-11 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-base outline-none [field-sizing:content] placeholder:text-brand-gray-500 md:text-sm" placeholder={mode === 'public' ? 'Escribe tu pregunta' : archivo ? 'Di qué hacer con el archivo, o envíalo así' : 'Pregunta o pide una operación'} value={draft} onKeyDown={handleKey} onPaste={(event) => adjuntar(event, event.clipboardData)} onChange={(event) => setDraft(event.target.value)} />
            <div className="flex items-center gap-1 px-1.5 pb-1.5">
              {mode === 'operational' && (
                <>
                  <input id={`${inputId}-archivo`} type="file" accept={FORMATOS_ARCHIVO} className="peer sr-only" aria-label="Adjuntar Excel, CSV, Word, PDF o imagen" onChange={(event) => { setArchivo(event.target.files?.[0] ?? null); event.target.value = ''; composer.current?.focus(); }} />
                  <label htmlFor={`${inputId}-archivo`} title="Excel, CSV, Word, PDF o imagen, hasta 6 MB" className={`${quietButton} cursor-pointer font-medium text-muted-foreground hover:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-brand-red`}><Paperclip aria-hidden="true" className="size-4" />Adjuntar</label>
                </>
              )}
              <span className="ml-auto hidden px-2 text-xs text-muted-foreground sm:pointer-fine:inline">Enter para enviar</span>
              <button type="submit" aria-label="Enviar consulta" title="Enviar" disabled={(!draft.trim() && !archivo) || busy} className="ml-auto inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-red text-white outline-none transition-colors hover:bg-brand-red-mid focus-visible:ring-2 focus-visible:ring-brand-red focus-visible:ring-offset-2 disabled:bg-muted disabled:text-brand-gray-500 sm:pointer-fine:ml-0"><ArrowUp aria-hidden="true" className="size-5" /></button>
            </div>
          </form>
        </div>
      )}
      </>}
    </section>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return <button type="button" className={`${quietButton} px-2 text-xs font-medium text-muted-foreground hover:text-foreground`} onClick={() => { navigator.clipboard?.writeText(text).then(() => setCopied(true), () => undefined); }}>
    <Icon aria-hidden="true" className="size-3.5" /><span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
  </button>;
}
