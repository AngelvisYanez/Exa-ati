import { ArrowLeftRight, Banknote, CloudDownload, HandCoins, ListChecks, PackageOpen, ReceiptText, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import type { AssistantCapability, ResultCell } from '@/lib/assistant-results';

type Question = { name: string; text: string; icon: LucideIcon; args?: Record<string, ResultCell> };

/** Preguntas de una consulta completa: se responden al pulsar, sin proveedor de IA. */
const questions: Question[] = [
  { name: 'consultar_ganancia', text: '¿Cuánto gané este mes?', icon: TrendingUp },
  { name: 'comparar_meses', text: '¿Cómo voy frente al mes pasado?', icon: ArrowLeftRight },
  { name: 'consultar_cuentas', text: '¿Quién me debe?', icon: HandCoins, args: { tipoCuenta: 'COBRAR' } },
  { name: 'mejores_clientes', text: '¿Quién me compra más?', icon: Users },
  { name: 'consultar_gastos', text: '¿En qué gasté este mes?', icon: ReceiptText },
  { name: 'listar_productos', text: '¿Qué productos se están acabando?', icon: PackageOpen, args: { estado: 'bajo' } },
  { name: 'consultar_caja', text: '¿Cuánto debería haber en mi caja?', icon: Banknote },
  { name: 'consultar_estado_descarga', text: '¿Cómo va la descarga del SRI?', icon: CloudDownload },
];
const MAX = 6;

const itemClass = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-brand-red disabled:opacity-50';

export function AssistantSuggestions({ capabilities, currentModule, busy, onRun, onPick, onShowAll }: {
  capabilities: AssistantCapability[]; currentModule: string | null; busy: boolean;
  onRun: (name: string, args: Record<string, unknown>, label: string) => void; onPick: (capability: AssistantCapability) => void; onShowAll: () => void;
}) {
  const find = ({ name, args }: Question) => capabilities.find((item) => item.name === name && (!args?.tipoCuenta || item.preset?.tipoCuenta === args.tipoCuenta));
  const available = questions.flatMap((question) => { const capability = find(question); return capability ? [{ ...question, module: capability.module }] : []; })
    .sort((a, b) => Number(b.module === currentModule) - Number(a.module === currentModule));
  // En un módulo sin preguntas propias se ofrecen sus primeras acciones.
  const contextual = available.some(({ module }) => module === currentModule) ? [] : capabilities.filter(({ module }) => module === currentModule).slice(0, 2);
  if (!capabilities.length) return null;
  return (
    <ul className="-mx-3 grid gap-1 @lg:grid-cols-2">
      {contextual.map((capability) => <li key={`${capability.name}:${capability.label}`}>
        <button type="button" disabled={busy} className={itemClass} onClick={() => onPick(capability)}><ListChecks aria-hidden="true" className="size-4 shrink-0 text-brand-red" />{capability.label}</button>
      </li>)}
      {available.slice(0, MAX - contextual.length).map(({ name, text, icon: Icon, args = {} }) => <li key={name}>
        <button type="button" disabled={busy} className={itemClass} onClick={() => onRun(name, args, text)}><Icon aria-hidden="true" className="size-4 shrink-0 text-brand-red" />{text}</button>
      </li>)}
      <li className="@lg:col-span-2"><button type="button" disabled={busy} className={`${itemClass} text-muted-foreground`} onClick={onShowAll}><ListChecks aria-hidden="true" className="size-4 shrink-0" />Ver todas las acciones</button></li>
    </ul>
  );
}
