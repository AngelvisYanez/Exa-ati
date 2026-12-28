"use client";

import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { leerDocumento, type DocumentoLeido } from '@/lib/archivo-asistente';
import { sriClient } from '@/lib/sriClient';
import type { AssistantCapability, AssistantHome, AssistantResult } from '@/lib/assistant-results';

export type Proposal = { id: string; title: string; company: string; ruc?: string; details: string[]; expiresAt: string; position?: number; total?: number };
type Reply = { text: string; href?: string; proposal?: Proposal; results?: AssistantResult[] };
type Message = { role: 'user' | 'assistant'; content: string; archivo?: string; href?: string; results?: AssistantResult[] };
type CapabilityStatus = { available: boolean; capabilities: AssistantCapability[]; error?: string };
/** `documento` es el texto del último archivo adjunto: acompaña a las preguntas siguientes. El archivo no se guarda. */
type Thread = { id: string; messages: Message[]; documento?: DocumentoLeido };
type History = { active: string; threads: Thread[] };
type ScopedHistory = { scope: string; history: History };

const firstThread: Thread = { id: 'initial', messages: [] };
const SIN_INSTRUCCIONES = 'Revisa este archivo';
const emptyHistory: History = { active: firstThread.id, threads: [firstThread] };

function loadHistory(key: string | null): History {
  if (!key) return emptyHistory;
  try {
    const parsed: History | null = JSON.parse(sessionStorage.getItem(key) ?? 'null');
    if (parsed?.threads.some((thread) => thread.id === parsed.active)) return parsed;
  } catch {
    // El almacenamiento puede estar deshabilitado en el navegador.
  }
  return emptyHistory;
}

function useAssistantState() {
  const pathname = usePathname() || '/';
  const { user, activeRuc, isLoading } = useAuth();
  const operational = Boolean(user?.id && user.tenantId);
  const planBlocked = Boolean(user && user.rol !== 'SUPERADMIN' && ['pendiente', 'vencido', 'cancelado'].includes(user.planEstado ?? ''));
  const mode = isLoading && !user ? 'loading' : planBlocked ? 'billing' : operational ? 'operational' : pathname === '/' ? 'public' : 'login';
  const key = operational && user ? `exa:assistant:v1:${user.id}:${user.tenantId}:${activeRuc ?? ''}` : null;
  const scope = `${mode}:${key ?? ''}`;
  const [stored, setStored] = useState<ScopedHistory | null>(null);
  const [pending, setPending] = useState<{ scope: string; proposal: Proposal } | null>(null);
  const [status, setStatus] = useState<{ scope: string; value: CapabilityStatus } | null>(null);
  const [home, setHome] = useState<{ scope: string; value: AssistantHome | null } | null>(null);
  const [activity, setActivity] = useState<{ scope: string; busy?: boolean; leyendo?: boolean; error?: string; retry?: { text: string; archivo?: File } }>({ scope });
  const [open, setOpen] = useState(false);
  const [lastScope, setLastScope] = useState(scope);
  const request = useRef<AbortController | null>(null);
  const showStatus = open || pathname === '/asistente';
  const history = stored?.scope === scope ? stored.history : emptyHistory;
  const thread = history.threads.find(({ id }) => id === history.active);
  const messages = thread?.messages ?? [];
  const showHome = showStatus && mode === 'operational' && messages.length === 0;

  if (lastScope !== scope) {
    setLastScope(scope);
    setPending(null);
  }

  useEffect(() => {
    return () => { request.current?.abort(); request.current = null; };
  }, [scope]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const loaded = mode === 'operational' ? loadHistory(key) : emptyHistory;
      setStored((previous) => previous?.scope === scope ? previous : { scope, history: loaded });
    });
    return () => { active = false; };
  }, [scope, key, mode]);

  useEffect(() => {
    if (mode !== 'operational' || !key || stored?.scope !== scope) return;
    try { sessionStorage.setItem(key, JSON.stringify(stored.history)); } catch { /* Storage is optional. */ }
  }, [key, mode, scope, stored]);

  useEffect(() => {
    if (!showStatus || mode !== 'operational') return;
    const controller = new AbortController();
    sriClient.getChatStatus(controller.signal).then((value: CapabilityStatus) => {
      if (!controller.signal.aborted) setStatus({ scope, value });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setStatus({ scope, value: { available: false, capabilities: [], error: error instanceof Error ? error.message : undefined } });
    });
    return () => controller.abort();
  }, [mode, scope, showStatus, user?.modulos, user?.planCodigo]);

  // Se consulta al abrir cada conversación vacía, así las cifras reflejan los cambios recién confirmados.
  useEffect(() => {
    if (!showHome) return;
    const controller = new AbortController();
    sriClient.getChatHome(controller.signal).then((value: AssistantHome) => {
      if (!controller.signal.aborted) setHome({ scope, value });
    }).catch(() => {
      if (!controller.signal.aborted) setHome({ scope, value: null });
    });
    return () => controller.abort();
  }, [showHome, scope, history.active, user?.modulos, user?.planCodigo]);

  function changeHistory(next: History) { setStored({ scope, history: next }); }

  function writeMessages(next: Message[], documento = thread?.documento) {
    changeHistory({ ...history, threads: history.threads.map((thread) => thread.id === history.active ? { ...thread, messages: next.slice(-60), documento } : thread) });
  }

  async function send(text: string, decision?: 'confirm' | 'cancel', action?: { name: string; args: Record<string, unknown> }, previous = messages, archivo?: File) {
    const value = text.trim() || (archivo ? SIN_INSTRUCCIONES : '');
    const proposal = pending?.scope === scope ? pending.proposal : null;
    if ((!value && !decision) || request.current || (decision && !proposal) || (mode !== 'public' && mode !== 'operational')) return false;
    const controller = new AbortController();
    request.current = controller;
    setActivity({ scope, busy: true, leyendo: !!archivo });
    let documento = thread?.documento;
    const next: Message[] = value ? [...previous, { role: 'user', content: value, archivo: archivo?.name }] : previous;
    if (value && !action) writeMessages(next);

    try {
      if (!decision && proposal) {
        setPending(null);
        await sriClient.chat('', [], { proposalId: proposal.id, decision: 'cancel', signal: controller.signal }).catch(() => undefined);
        if (controller.signal.aborted) return false;
      }
      let result: Reply;
      if (archivo) {
        documento = await leerDocumento(archivo);
        if (controller.signal.aborted) return false;
        writeMessages(next, documento);
        setActivity({ scope, busy: true });
      }
      if (mode === 'public') {
        const res = await fetch('/api/marketing/asistente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: value }), signal: controller.signal });
        result = await res.json();
        if (!res.ok) throw new Error((result as Reply & { message?: string }).message ?? 'La guía no está disponible.');
      } else {
        const context = previous.slice(-12).map(({ role, content }) => ({ role, content: content.slice(0, 4000) }));
        result = await sriClient.chat(value, context, { pathname, action, documento, interpretar: archivo && !text.trim() ? true : undefined, signal: controller.signal, ...(decision && proposal ? { proposalId: proposal.id, decision } : {}) });
      }
      if (controller.signal.aborted) return false;
      setPending(result.proposal ? { scope, proposal: result.proposal } : null);
      writeMessages([...next, { role: 'assistant', content: result.text, href: result.href, results: result.results }], documento);
      setActivity({ scope });
      return true;
    } catch (error) {
      if (controller.signal.aborted) return false;
      if (decision) setPending(null);
      setActivity({ scope, error: error instanceof Error ? error.message : 'La consulta no se pudo completar.', ...(value && !action ? { retry: { text, archivo } } : {}) });
      return false;
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  /** Repite la última pregunta sin duplicarla. Las confirmaciones nunca se reintentan: podrían haberse ejecutado. */
  function retry() {
    const failed = activity.scope === scope ? activity.retry : undefined;
    if (failed) void send(failed.text, undefined, undefined, messages.at(-1)?.role === 'user' ? messages.slice(0, -1) : messages, failed.archivo);
  }

  /** Deja de enviar el último archivo con las preguntas. */
  function dropDocument() {
    if (thread) changeHistory({ ...history, threads: history.threads.map((item) => item.id === thread.id ? { ...item, documento: undefined } : item) });
  }

  function selectConversation(id: string) {
    if (activity.scope === scope && activity.busy) return;
    if (pending?.scope === scope) {
      void sriClient.chat('', [], { proposalId: pending.proposal.id, decision: 'cancel' }).catch(() => undefined);
      setPending(null);
    }
    setActivity({ scope });
    if (id === 'new') {
      const thread = { id: crypto.randomUUID(), messages: [] };
      changeHistory({ active: thread.id, threads: [thread, ...history.threads].slice(0, 12) });
    } else changeHistory({ ...history, active: id });
  }

  return { documento: thread?.documento, dropDocument, sendFile: (text: string, archivo: File) => send(text, undefined, undefined, messages, archivo), reading: activity.scope === scope && !!activity.leyendo,
    mode, scope, open, setOpen, send, retry, canRetry: activity.scope === scope && !!activity.retry, runAction: (name: string, args: Record<string, unknown>, label: string) => send(label, undefined, { name, args }), selectConversation, history, messages, proposal: pending?.scope === scope ? pending.proposal : null,
    home: home?.scope === scope ? home.value : undefined,
    capabilities: status?.scope === scope ? status.value.capabilities : [], providerIssue: status?.scope === scope && !status.value.available ? status.value.error ?? 'El chat de texto libre necesita un proveedor de IA. Puedes seguir operando desde Acciones.' : null,
    busy: activity.scope === scope && !!activity.busy, error: activity.scope === scope ? activity.error : undefined,
    company: user?.empresaActiva?.nombre ?? user?.nombre ?? 'Empresa activa', pathname };
}

const AssistantContext = createContext<ReturnType<typeof useAssistantState> | null>(null);

export function AssistantProvider({ children }: { children: ReactNode }) {
  const state = useAssistantState();
  return <AssistantContext.Provider value={state}>{children}</AssistantContext.Provider>;
}

export function useAssistant() {
  const assistant = use(AssistantContext);
  if (!assistant) throw new Error('AssistantProvider is required');
  return assistant;
}
